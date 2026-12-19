/**
 * Фоновый исполнитель генерации. Живёт в процессе сервера (globalThis), берёт из БД треки в статусе
 * `queued` из партий `running` и запускает их с ограничением параллелизма (настройка concurrency).
 * Движок: fmusic (flowmusic-cli) или демо-синтез, если fmusic не найден.
 */
import fs from "node:fs";
import path from "node:path";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { batches, tracks } from "@/db/schema";
import { DRUMS } from "@/lib/catalog";
import { synthDemoWav } from "./demo-audio";
import { generateWithFmusic, getCredits, getEngine } from "./fmusic";
import { audioDuration, ensureDir, moveFile, safeRmDir, trackBaseName } from "./files";
import { writeBatchFiles, writeTrackMeta } from "./manifest";
import { withRetries } from "./retry";
import { getSettings } from "./settings";

interface RunnerState {
  active: Set<number>;
  ticking: boolean;
  again: boolean;
  initialized: boolean;
}

const g = globalThis as typeof globalThis & { __hrRunner?: RunnerState };
function st(): RunnerState {
  if (!g.__hrRunner) g.__hrRunner = { active: new Set(), ticking: false, again: false, initialized: false };
  return g.__hrRunner;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function activeCount(): number {
  return st().active.size;
}

/**
 * Атомарный захват трека: статус меняется только если трек всё ещё `queued`.
 * Отсюда `true` — трек наш, `false` — его уже забрал другой проход (или другой процесс).
 * Без условия в WHERE два прохода могли бы генерировать один трек одновременно.
 */
export async function claimTrack(id: number): Promise<boolean> {
  const claimed = await db
    .update(tracks)
    .set({ status: "generating", updatedAt: new Date() })
    .where(and(eq(tracks.id, id), eq(tracks.status, "queued")))
    .returning({ id: tracks.id });
  return claimed.length > 0;
}

export function kick(): void {
  void tick().catch((e) => console.error("[runner]", e));
}

async function tick(): Promise<void> {
  const s = st();
  if (s.ticking) {
    s.again = true;
    return;
  }
  s.ticking = true;
  try {
    do {
      s.again = false;
      if (!s.initialized) {
        s.initialized = true;
        // После перезапуска сервера незавершённые генерации возвращаем в очередь.
        await db.update(tracks).set({ status: "queued" }).where(eq(tracks.status, "generating"));
      }
      const settings = await getSettings();
      const free = settings.concurrency - s.active.size;
      if (free <= 0) continue;
      const rows = await db
        .select({ id: tracks.id })
        .from(tracks)
        .innerJoin(batches, eq(tracks.batchId, batches.id))
        .where(and(eq(tracks.status, "queued"), eq(batches.status, "running")))
        .orderBy(asc(tracks.number))
        .limit(free);
      for (const r of rows) {
        if (!(await claimTrack(r.id))) continue;
        s.active.add(r.id);
        void runTrack(r.id)
          .catch(async (e: unknown) => {
            console.error("[runner] track", r.id, e);
            await db
              .update(tracks)
              .set({ status: "failed", error: String(e instanceof Error ? e.message : e).slice(0, 500), updatedAt: new Date() })
              .where(eq(tracks.id, r.id));
          })
          .finally(() => {
            s.active.delete(r.id);
            kick();
          });
      }
    } while (s.again);
  } finally {
    s.ticking = false;
  }
}

interface Outcome {
  ok: boolean;
  file?: string;
  durationSec?: number | null;
  clipId?: string | null;
  message?: string;
  fatal?: "credits" | "auth" | "blocked" | null;
}

async function runTrack(id: number): Promise<void> {
  const [row] = await db.select().from(tracks).where(eq(tracks.id, id));
  if (!row) return;
  const [batch] = await db.select().from(batches).where(eq(batches.id, row.batchId));
  if (!batch) return;
  const settings = await getSettings();
  const engine = await getEngine(settings);
  const useDemo = engine.mode === "demo";

  if (!batch.startedAt) {
    const creditsBefore = !useDemo && engine.available ? await getCredits(settings) : null;
    await db
      .update(batches)
      .set({ startedAt: new Date(), engine: engine.mode, creditsBefore })
      .where(eq(batches.id, batch.id));
  }
  await db
    .update(tracks)
    .set({ attempts: sql`${tracks.attempts} + 1`, error: null })
    .where(eq(tracks.id, id));

  ensureDir(batch.dirPath);
  const base = trackBaseName(row);
  let outcome: Outcome;

  if (useDemo) {
    outcome = await sleep(1200 + Math.random() * 2600).then(() => {
      const drum = DRUMS[row.drums];
      const { buffer, durationSec } = synthDemoWav({
        seed: row.number * 7919 + row.bpm,
        bpm: row.bpm,
        keyName: row.keyName,
        hasKick: !!drum?.kick,
        hasPercussion: !!drum && !drum.none,
        style: row.style,
      });
      const file = path.join(batch.dirPath, `${base}.wav`);
      fs.writeFileSync(file, buffer);
      return { ok: true, file, durationSec, clipId: null } as Outcome;
    });
  } else if (!engine.available) {
    outcome = { ok: false, message: engine.reason ?? "fmusic недоступен" };
  } else {
    const tmpDir = path.join(batch.dirPath, ".tmp", row.code);
    ensureDir(tmpDir);
    // Политика повторов — в ./retry: тестируется без БД и без реального fmusic.
    const { result: res } = await withRetries(
      () => generateWithFmusic(settings, { prompt: row.prompt, title: row.title, vocal: row.vocal }, tmpDir),
      settings.maxRetries,
    );
    if (!res.ok) {
      outcome = { ok: false, message: res.message, fatal: res.fatal };
    } else {
      let primary = "";
      for (const f of res.audioFiles) {
        const dest = path.join(batch.dirPath, `${base}${path.extname(f).toLowerCase()}`);
        moveFile(f, dest);
        if (!primary) primary = dest;
      }
      if (res.sidecar) {
        try {
          fs.writeFileSync(path.join(batch.dirPath, `${base}.flow.json`), JSON.stringify(res.sidecar, null, 2), "utf8");
        } catch {
          /* не критично */
        }
      }
      outcome = { ok: true, file: primary, durationSec: res.durationSec, clipId: res.clipId };
    }
    // Удаляем только внутри каталога партии: защита от ошибки в пути.
    safeRmDir(tmpDir, batch.dirPath);
  }

  if (!outcome.ok || !outcome.file) {
    await db
      .update(tracks)
      .set({ status: "failed", error: (outcome.message ?? "Неизвестная ошибка").slice(0, 500), updatedAt: new Date() })
      .where(and(eq(tracks.id, id), eq(tracks.status, "generating")));
    if (outcome.fatal === "credits" || outcome.fatal === "auth") {
      await db.update(batches).set({ status: "paused" }).where(eq(batches.status, "running"));
    }
  } else {
    const stat = fs.statSync(/* turbopackIgnore: true */ outcome.file);
    const dur = outcome.durationSec ?? audioDuration(outcome.file);
    const upd = await db
      .update(tracks)
      .set({
        status: "review",
        filePath: outcome.file,
        fileFormat: path.extname(outcome.file).slice(1).toLowerCase(),
        fileSize: stat.size,
        durationSec: dur,
        clipId: outcome.clipId ?? null,
        generatedAt: new Date(),
        rating: null,
        defectReason: null,
        reviewedAt: null,
        error: null,
        updatedAt: new Date(),
      })
      .where(and(eq(tracks.id, id), eq(tracks.status, "generating")))
      .returning();
    if (upd[0]) writeTrackMeta(upd[0], batch.number);
  }
  await finalizeBatch(batch.id);
}

export async function finalizeBatch(batchId: number): Promise<void> {
  const [cnt] = await db
    .select({ n: sql<number>`count(*)` })
    .from(tracks)
    .where(and(eq(tracks.batchId, batchId), inArray(tracks.status, ["queued", "generating"])));
  if (Number(cnt?.n ?? 0) === 0) {
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    if (b && b.status === "running") {
      let creditsAfter: number | null = null;
      if (b.engine === "fmusic") creditsAfter = await getCredits(await getSettings());
      await db.update(batches).set({ status: "done", finishedAt: new Date(), creditsAfter }).where(eq(batches.id, batchId));
    }
  }
  await writeBatchFiles(batchId);
}
