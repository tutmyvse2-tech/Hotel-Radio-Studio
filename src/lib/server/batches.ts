import path from "node:path";
import { desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { batches, tracks } from "@/db/schema";
import {
  BASSES, DRUMS, LEADS, STYLE_BY_ID, SUBGENRE_BY_ID, TEXTURES, DAYPART_BY_ID, ZONE_BY_ID,
} from "@/lib/catalog";
import {
  buildPrompt, mulberry32, planTracks, type BatchParams, type PlanContext, type PlannedTrack, type PromptSpec,
} from "@/lib/promptgen";
import { makeTitle } from "@/lib/names";
import { batchDirName, ensureDir, safeRmDir, safeUnlink } from "./files";
import { writeBatchFiles } from "./manifest";
import { kick } from "./runner";
import { getSettings } from "./settings";

export async function loadPlanContext(): Promise<PlanContext> {
  const settings = await getSettings();
  const rows = await db
    .select({ title: tracks.title, prompt: tracks.prompt, style: tracks.style, zone: tracks.zone, daypart: tracks.daypart, status: tracks.status })
    .from(tracks);
  const ctx: PlanContext = {
    styleShares: settings.styleShares,
    styleCounts: {},
    cellCounts: {},
    usedTitles: new Set(),
    usedPrompts: new Set(),
  };
  for (const r of rows) {
    ctx.usedTitles.add(r.title.toLowerCase());
    ctx.usedPrompts.add(r.prompt);
    if (r.status === "defect" || r.status === "failed") continue;
    ctx.styleCounts[r.style] = (ctx.styleCounts[r.style] ?? 0) + 1;
    const k = `${r.style}|${r.zone}|${r.daypart}`;
    ctx.cellCounts[k] = (ctx.cellCounts[k] ?? 0) + 1;
  }
  return ctx;
}

export async function previewBatch(params: BatchParams): Promise<{ seed: number; items: PlannedTrack[]; startNumber: number }> {
  const seed = params.seed ?? Math.floor(Math.random() * 2 ** 31);
  const ctx = await loadPlanContext();
  const items = planTracks({ ...params, seed }, ctx);
  const [mx] = await db.select({ m: sql<number>`coalesce(max(${tracks.number}), 0)` }).from(tracks);
  return { seed, items, startNumber: Number(mx?.m ?? 0) + 1 };
}

function int(v: unknown, lo: number, hi: number, def: number): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
}

export function sanitizeSpec(raw: unknown): PromptSpec {
  const s = (raw ?? {}) as Record<string, unknown>;
  const style = String(s.style);
  const zone = String(s.zone);
  const daypart = String(s.daypart);
  const subgenre = String(s.subgenre);
  const lead = String(s.lead);
  const drums = String(s.drums);
  const bass = String(s.bass);
  if (!(style in STYLE_BY_ID) || !(zone in ZONE_BY_ID) || !(daypart in DAYPART_BY_ID)) throw new Error("Некорректные признаки трека");
  if (!(subgenre in SUBGENRE_BY_ID) || !(lead in LEADS) || !(drums in DRUMS) || !(bass in BASSES)) {
    throw new Error("Некорректные признаки трека (поджанр/тембр/ритм)");
  }
  const texture = s.texture && String(s.texture) in TEXTURES ? String(s.texture) : null;
  return {
    style: style as PromptSpec["style"],
    zone: zone as PromptSpec["zone"],
    daypart: daypart as PromptSpec["daypart"],
    subgenre,
    lead,
    drums,
    bass,
    bpm: int(s.bpm, 40, 160, 90),
    keyName: String(s.keyName ?? "A minor").slice(0, 24),
    vocal: !!s.vocal,
    room: int(s.room, 0, 99, 0),
    texture,
    zoneVariant: int(s.zoneVariant, 0, 9, 0),
    dayVariant: int(s.dayVariant, 0, 9, 0),
    tpl: int(s.tpl, 0, 9, 0),
    level: int(s.level, 0, 5, 0),
  };
}

export interface NewBatchInput {
  params: BatchParams;
  items?: { title: string; spec: unknown; energy?: number }[];
}

export async function createBatch(input: NewBatchInput): Promise<{ id: number; number: number }> {
  const settings = await getSettings();
  const ctx = await loadPlanContext();
  const rng = mulberry32(Math.floor(Math.random() * 2 ** 31));
  let planned: PlannedTrack[];

  if (input.items?.length) {
    planned = input.items.slice(0, 200).map((it) => {
      const spec = sanitizeSpec(it.spec);
      let title = String(it.title ?? "").trim().slice(0, 80);
      if (!title || ctx.usedTitles.has(title.toLowerCase())) {
        title = makeTitle(rng, ctx.usedTitles, { style: spec.style, zone: spec.zone, daypart: spec.daypart });
      } else {
        ctx.usedTitles.add(title.toLowerCase());
      }
      return { title, spec, energy: int(it.energy, 1, 5, 3), prompt: buildPrompt(spec) };
    });
  } else {
    planned = planTracks(input.params, ctx);
  }
  if (!planned.length) throw new Error("Пустая партия");

  ensureDir(settings.rootDir);
  const now = new Date();

  const created = await db.transaction(async (tx) => {
    const [bm] = await tx.select({ m: sql<number>`coalesce(max(${batches.number}), 0)` }).from(batches);
    const number = Number(bm?.m ?? 0) + 1;
    const [tm] = await tx.select({ m: sql<number>`coalesce(max(${tracks.number}), 0)` }).from(tracks);
    let n = Number(tm?.m ?? 0);

    const styleSet = new Set(planned.map((p) => p.spec.style));
    const name = batchDirName(number, now, styleSet.size === 1 ? [...styleSet][0] : undefined);
    const dirPath = path.join(settings.rootDir, name);
    ensureDir(dirPath);

    const [b] = await tx
      .insert(batches)
      .values({
        number,
        name,
        dirPath,
        status: "running",
        count: planned.length,
        engine: "pending",
        params: { ...input.params, count: planned.length } as unknown as Record<string, unknown>,
      })
      .returning();

    await tx.insert(tracks).values(
      planned.map((p) => {
        n++;
        return {
          number: n,
          code: `LF-${String(n).padStart(4, "0")}`,
          batchId: b.id,
          title: p.title,
          status: "queued",
          style: p.spec.style,
          zone: p.spec.zone,
          daypart: p.spec.daypart,
          subgenre: p.spec.subgenre,
          bpm: p.spec.bpm,
          keyName: p.spec.keyName,
          lead: p.spec.lead,
          drums: p.spec.drums,
          bass: p.spec.bass,
          vocal: p.spec.vocal,
          energy: p.energy,
          spec: p.spec as unknown as Record<string, unknown>,
          prompt: p.prompt,
          promptLevel: p.spec.level,
        };
      }),
    );
    return { id: b.id, number };
  });

  await writeBatchFiles(created.id);
  kick();
  return created;
}

export async function setBatchStatus(id: number, status: "running" | "paused"): Promise<void> {
  await db
    .update(batches)
    .set({ status, finishedAt: null })
    .where(eq(batches.id, id));
  if (status === "running") kick();
}

export async function retryFailed(id: number): Promise<number> {
  const res = await db
    .update(tracks)
    .set({ status: "queued", error: null, updatedAt: new Date() })
    .where(sql`${tracks.batchId} = ${id} and ${tracks.status} = 'failed'`)
    .returning({ id: tracks.id });
  if (res.length) await setBatchStatus(id, "running");
  return res.length;
}

export async function deleteBatch(id: number, removeFiles: boolean): Promise<void> {
  const [b] = await db.select().from(batches).where(eq(batches.id, id));
  if (!b) return;
  if (removeFiles && /^B\d{3,}_/.test(path.basename(b.dirPath))) safeRmDir(b.dirPath);
  await db.delete(batches).where(eq(batches.id, id));
}

export async function latestBatchNumber(): Promise<number> {
  const [b] = await db.select({ n: batches.number }).from(batches).orderBy(desc(batches.number)).limit(1);
  return b?.n ?? 0;
}

/** Удаляет все файлы трека с тем же базовым именем (wav, m4a, meta.json, flow.json). */
export function removeTrackFiles(filePath: string | null): void {
  if (!filePath) return;
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, path.extname(filePath));
  for (const ext of [".wav", ".m4a", ".mp3", ".meta.json", ".flow.json"]) safeUnlink(path.join(dir, base + ext));
}
