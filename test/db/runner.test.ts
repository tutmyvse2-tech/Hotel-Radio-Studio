/**
 * Оркестрация `src/lib/server/runner.ts` на настоящем PostgreSQL.
 *
 * Здесь проверяется то, что живёт в SQL и не проверяется чистыми тестами:
 * параллелизм без превышения `concurrency`, отсутствие двойного захвата трека,
 * пауза всех партий при нехватке кредитов, продолжение после паузы, финализация
 * партии и восстановление статуса `generating` после рестарта сервера.
 *
 * Запуск: TEST_DATABASE_URL=postgresql://… npm run test:db
 * Без переменной тесты пропускаются — обычный `npm test` остаётся без базы.
 *
 * ВАЖНО: тесты чистят таблицы в указанной базе. Указывай отдельную тестовую базу.
 */
import { skipReason } from "./setup.js";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { pool, db } from "../../src/db/index.js";
import { batches, tracks } from "../../src/db/schema.js";
import { getSettings } from "../../src/lib/server/settings.js";
import { createBatch } from "../../src/lib/server/batches.js";
import { ensureSchema } from "../../src/db/ensure.js";
import { claimTrack, kick, activeCount } from "../../src/lib/server/runner.js";
import { saveSettings } from "../../src/lib/server/settings.js";
import { makeFakeCli } from "../fake-fmusic.js";
import { eq, sql } from "drizzle-orm";
import type { AppSettings } from "../../src/lib/types.js";
import { STYLES } from "../../src/lib/catalog.js";

/* ---------- окружение ---------- */

const skip = skipReason;

const tmpRoots: string[] = [];
const cleaners: (() => void)[] = [];

/** Чистый каталог музыки под конкретный тест. */
function musicDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hr-runner-"));
  tmpRoots.push(dir);
  return dir;
}

/** Подставной fmusic в нужном режиме + уборка после теста. */
function fakeCli(mode: string): string {
  const cli = makeFakeCli();
  cleaners.push(cli.cleanup);
  return `${cli.command} ${mode}`;
}

function baseSettings(over: Partial<AppSettings>): AppSettings {
  const styleShares = Object.fromEntries(STYLES.map((s) => [s.id, s.share])) as AppSettings["styleShares"];
  return {
    rootDir: musicDir(),
    engine: "fmusic",
    fmusicCommand: "",
    profile: "",
    model: "lyria-3.5",
    direct: true,
    format: "wav",
    concurrency: 2,
    timeoutSec: 300,
    maxRetries: 0,
    targetTotal: 2000,
    expectedDurationSec: 180,
    creditsPerTrack: 5,
    creditsMonthly: 10000,
    defectRate: 0.1,
    styleShares,
    deleteDefectFiles: false,
    ...over,
  };
}

/**
 * Ждём, пока раннер домолотит текущие треки. Без этого задачи предыдущего теста
 * продолжают писать в базу и мешают следующему сценарию.
 */
async function settle(timeoutMs = 20000): Promise<void> {
  const started = Date.now();
  while (activeCount() > 0 && Date.now() - started < timeoutMs) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** Сброс состояния: таблицы, состояние раннера в globalThis, настройки. */
async function reset(over: Partial<AppSettings> = {}): Promise<void> {
  await settle();
  await ensureSchema();
  // app_settings не трогаем: saveSettings ниже полностью перезаписывает строку,
  // а удаление таблицы сбило бы кэш getSettings (он живёт 1.5 с).
  await db.execute(sql`truncate table ${tracks}, ${batches} restart identity cascade`);
  // Раннер держит флаг initialized в globalThis — сбрасываем, иначе восстановление
  // после «рестарта» не проверить.
  delete (globalThis as { __hrRunner?: unknown }).__hrRunner;
  await saveSettings(baseSettings(over));
}

/**
 * Партия с треками напрямую, без createBatch: тот в конце вызывает kick()
 * и запускает генерацию сам — сценарии тестов перемешались бы.
 */
async function seedBatch(count: number, status = "queued"): Promise<number> {
  const settings = await getSettings();
  const [maxB] = await db.select({ m: sql<number>`coalesce(max(${batches.number}), 0)` }).from(batches);
  const number = Number(maxB?.m ?? 0) + 1;
  const dir = path.join(settings.rootDir, `B${String(number).padStart(3, "0")}_test`);
  fs.mkdirSync(dir, { recursive: true });

  const [b] = await db
    .insert(batches)
    .values({ number, name: path.basename(dir), dirPath: dir, status: "running", count })
    .returning({ id: batches.id });

  const [maxT] = await db.select({ m: sql<number>`coalesce(max(${tracks.number}), 0)` }).from(tracks);
  const base = Number(maxT?.m ?? 0);
  const rows = Array.from({ length: count }, (_, i) => ({
    number: base + i + 1,
    code: `TT-${String(base + i + 1).padStart(4, "0")}`,
    batchId: b.id,
    title: `Тестовый трек ${i + 1}`,
    status,
    style: "lounge",
    zone: "lobby",
    daypart: "evening",
    subgenre: "warm",
    bpm: 90,
    keyName: "F dorian",
    lead: "rhodes",
    drums: "brush-ride",
    bass: "upright",
    prompt: "warm lounge, 90 BPM, instrumental, soft rhodes, brushed drums",
    spec: {},
  }));
  await db.insert(tracks).values(rows);
  return b.id;
}

async function statuses(batchId: number): Promise<string[]> {
  const rows = await db.select({ s: tracks.status }).from(tracks).where(eq(tracks.batchId, batchId)).orderBy(tracks.number);
  return rows.map((r) => r.s);
}

async function waitFor(label: string, check: () => Promise<boolean>, timeoutMs = 25000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`не дождались: ${label}`);
}

const allIn = (b: number, list: string[]) => async () => (await statuses(b)).every((s) => list.includes(s));

test.after(async () => {
  // Даём последним задачам раннера домолотить: иначе они пишут в уже закрытый пул,
  // и прогон падает на уровне файла, а не конкретного теста.
  await settle();
  for (const c of cleaners) c();
  for (const d of tmpRoots) {
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {
      /* уже нет */
    }
  }
  await pool.end();
});

/* ---------- восстановление после рестарта ---------- */

test("после рестарта треки в статусе generating возвращаются в очередь и доезжают", { skip }, async () => {
  await reset({ concurrency: 2, fmusicCommand: fakeCli("ok") });
  // Партия, которая «осталась в работе» после падения сервера.
  const batchId = await seedBatch(3, "generating");

  delete (globalThis as { __hrRunner?: unknown }).__hrRunner;
  kick();
  await waitFor("все треки на проверке", allIn(batchId, ["review"]));

  const rows = await db.select().from(tracks).where(eq(tracks.batchId, batchId));
  assert.equal(rows.length, 3);
  for (const r of rows) {
    assert.equal(r.status, "review");
    assert.ok(r.filePath && fs.existsSync(r.filePath), `файл трека ${r.code} должен существовать`);
    assert.equal(r.attempts, 1, "зависший трек не должен генерироваться дважды");
  }
});

/* ---------- параллелизм ---------- */

test("параллелизм не превышает concurrency и треки не захватываются дважды", { skip }, async () => {
  await reset({ concurrency: 2, fmusicCommand: fakeCli("slow:600"), maxRetries: 0 });
  const batchId = await seedBatch(5);

  let peak = 0;
  const started = Date.now();
  kick();

  // Опрашиваем статусы, пока партия не завершится, и запоминаем максимум одновременных генераций.
  while (Date.now() - started < 30000) {
    const list = await statuses(batchId);
    peak = Math.max(peak, list.filter((s) => s === "generating").length);
    if (list.every((s) => s === "review")) break;
    await new Promise((r) => setTimeout(r, 40));
  }

  assert.equal((await statuses(batchId)).every((s) => s === "review"), true, "все треки должны доехать");
  assert.ok(peak <= 2, `одновременно работало ${peak} трека при concurrency=2`);
  assert.ok(peak >= 1, "хотя бы один трек должен был работать");

  const rows = await db.select().from(tracks).where(eq(tracks.batchId, batchId));
  assert.equal(rows.filter((r) => r.attempts !== 1).length, 0, "у каждого трека ровно одна попытка");

  const files = rows.map((r) => path.basename(r.filePath ?? ""));
  assert.equal(new Set(files).size, rows.length, "у треков должны быть разные файлы");
  await waitFor("активные задачи завершились", async () => activeCount() === 0, 10000);
});

test("захват трека атомарен: из двух одновременных попыток побеждает одна", { skip }, async () => {
  await reset({ fmusicCommand: fakeCli("ok") });
  const batchId = await seedBatch(2);
  const rows = await db.select({ id: tracks.id }).from(tracks).where(eq(tracks.batchId, batchId)).orderBy(tracks.number);
  const [first, second] = rows;

  // Один и тот же трек пытаются забрать два прохода одновременно.
  const results = await Promise.all([claimTrack(first.id), claimTrack(first.id)]);
  assert.equal(results.filter(Boolean).length, 1, "трек должен достаться ровно одному проходу");

  const [row] = await db.select({ s: tracks.status }).from(tracks).where(eq(tracks.id, first.id));
  assert.equal(row.s, "generating");

  // Уже занятый трек второй раз не отдаётся, а свободный — забирается.
  assert.equal(await claimTrack(first.id), false);
  assert.equal(await claimTrack(second.id), true);
});

test("повторные kick во время работы не запускают трек второй раз", { skip }, async () => {
  await reset({ concurrency: 2, fmusicCommand: fakeCli("slow:400"), maxRetries: 0 });
  const batchId = await seedBatch(3);

  kick();
  await new Promise((r) => setTimeout(r, 60));
  kick();
  await new Promise((r) => setTimeout(r, 60));
  kick();
  await waitFor("партия доехала", allIn(batchId, ["review"]), 30000);

  const rows = await db.select().from(tracks).where(eq(tracks.batchId, batchId));
  const attempts = rows.map((r) => r.attempts);
  assert.deepEqual(attempts, [1, 1, 1], `попытки не должны дублироваться: ${attempts.join(",")}`);
});

/* ---------- финализация ---------- */

test("последний трек закрывает партию: done, время окончания и кредиты после", { skip }, async () => {
  await reset({ concurrency: 2, fmusicCommand: fakeCli("ok"), maxRetries: 0 });
  const batchId = await seedBatch(2);

  kick();
  // Ждём именно статус партии: трек становится review чуть раньше, чем отработает finalizeBatch.
  await waitFor("партия закрылась", async () => {
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    return b?.status === "done";
  });

  const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
  assert.equal(b.status, "done");
  assert.equal(b.engine, "fmusic");
  assert.ok(b.startedAt, "время старта должно быть заполнено");
  assert.ok(b.finishedAt, "время окончания должно быть заполнено");
  assert.equal(b.creditsBefore, 1234, "кредиты до берутся из fmusic credits");
  assert.equal(b.creditsAfter, 1234);
});

/* ---------- кредиты и пауза ---------- */

test("нехватка кредитов: трек падает, все running партии встают на паузу", { skip }, async () => {
  await reset({ concurrency: 1, fmusicCommand: fakeCli("exit-37"), maxRetries: 0 });
  const batchId = await seedBatch(3);

  kick();
  await waitFor("партия на паузе", async () => {
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    return b?.status === "paused";
  });

  const rows = await db.select().from(tracks).where(eq(tracks.batchId, batchId)).orderBy(tracks.number);
  assert.equal(rows[0].status, "failed");
  assert.match(rows[0].error ?? "", /кредит/i);

  const untouched = rows.slice(1).filter((r) => r.status === "queued");
  assert.equal(untouched.length, 2, "остальные треки не должны запускаться после паузы");
  assert.equal(untouched.reduce((s, r) => s + r.attempts, 0), 0, "до них дело дойти не должно");
});

test("после устранения причины партия продолжается с того же места", { skip }, async () => {
  await reset({ concurrency: 1, fmusicCommand: fakeCli("exit-37"), maxRetries: 0 });
  const batchId = await seedBatch(3);

  kick();
  await waitFor("партия на паузе", async () => {
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    return b?.status === "paused";
  });

  // «Пополнили кредиты»: меняем команду на успешную и снимаем паузу.
  await saveSettings({ fmusicCommand: fakeCli("ok") });
  await db.update(batches).set({ status: "running" }).where(eq(batches.id, batchId));
  delete (globalThis as { __hrRunner?: unknown }).__hrRunner;
  kick();

  await waitFor("доехали оставшиеся", async () => (await statuses(batchId)).filter((s) => s === "review").length === 2, 30000);
  const list = await statuses(batchId);
  assert.equal(list.filter((s) => s === "failed").length, 1, "первый трек остаётся failed");
  assert.equal(list.filter((s) => s === "review").length, 2);
});

/* ---------- повторы и таймаут ---------- */

test("временная ошибка fmusic повторяется, и трек всё-таки доезжает", { skip }, async () => {
  await reset({ concurrency: 1, fmusicCommand: fakeCli("flaky:1"), maxRetries: 1 });
  const batchId = await seedBatch(1);

  const startedAt = Date.now();
  kick();
  await waitFor("трек дошёл после повтора", allIn(batchId, ["review"]), 30000);

  const [row] = await db.select().from(tracks).where(eq(tracks.batchId, batchId));
  assert.equal(row.status, "review");
  assert.equal(row.error, null, "ошибка должна быть стёрта после успеха");
  // attempts считает запуски трека, а не вызовы CLI; сам повтор виден по паузе 6 с.
  const took = Date.now() - startedAt;
  assert.ok(took >= 5500, `повтор должен был выждать паузу, весь трек занял ${took} мс`);
});

test("непонятный ответ fmusic: трек падает с текстом ошибки, а не висит", { skip }, async () => {
  // Сам таймаут процесса проверяется без базы (test/fmusic.test.ts): через настройки
  // его не выставить — timeoutSec зажат в диапазоне 60…3600 секунд.
  await reset({ concurrency: 1, fmusicCommand: fakeCli("garbage"), maxRetries: 0 });
  const batchId = await seedBatch(1);

  kick();
  // Сначала ждём закрытия партии: трек помечается failed чуть раньше, чем отработает finalizeBatch.
  await waitFor("партия закрылась", async () => {
    const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
    return b?.status === "done";
  });

  const [row] = await db.select().from(tracks).where(eq(tracks.batchId, batchId));
  assert.equal(row.status, "failed");
  assert.ok((row.error ?? "").length > 0, "ошибка должна быть записана в трек");
  assert.match(row.error ?? "", /код выхода|json|fmusic/i);

  const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
  assert.equal(b.status, "done", "партия с единственным упавшим треком всё равно закрывается");
});

/* ---------- демо-режим ---------- */

test("демо-режим генерирует файл и не трогает кредиты", { skip }, async () => {
  await reset({ engine: "demo", concurrency: 1, fmusicCommand: "/nonexistent/fmusic-cli" });
  const batchId = await seedBatch(1);

  kick();
  await waitFor("демо-трек готов", allIn(batchId, ["review"]), 20000);

  const [row] = await db.select().from(tracks).where(eq(tracks.batchId, batchId));
  assert.equal(row.status, "review");
  assert.ok(row.filePath && fs.existsSync(row.filePath));
  assert.ok((row.durationSec ?? 0) > 0, "длительность должна быть посчитана");

  const [b] = await db.select().from(batches).where(eq(batches.id, batchId));
  assert.equal(b.engine, "demo");
  assert.equal(b.creditsBefore, null);
  assert.equal(b.creditsAfter, null);
});
