/**
 * Обёртка над flowmusic-cli: сборка команды, разбор ответа, классификация ошибок.
 *
 * Тесты гоняют подставной CLI (см. test/fake-fmusic.ts) — настоящий fmusic и аккаунт
 * Flow Music не нужны, кредиты не тратятся. Проверяются именно те ветки, которые
 * в бою приводят к «партия встала, а причина непонятна»: коды 3/8/9/12 (вход),
 * 21 (политика), 30/31 (временные), 37 (кредиты), таймаут, битый JSON, пустой ответ.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  generateWithFmusic,
  getAccount,
  getCredits,
  getEngine,
  runProcess,
  splitCommand,
} from "../src/lib/server/fmusic.js";
import { STYLES } from "../src/lib/catalog.js";
import type { AppSettings } from "../src/lib/types.js";
import { makeFakeCli, tempDir } from "./fake-fmusic.js";

/* ---------- помощники ---------- */

function settings(over: Partial<AppSettings> = {}): AppSettings {
  const styleShares = Object.fromEntries(STYLES.map((s) => [s.id, s.share])) as AppSettings["styleShares"];
  return {
    rootDir: os.tmpdir(),
    engine: "fmusic",
    fmusicCommand: "",
    profile: "",
    model: "lyria-3.5",
    direct: true,
    format: "wav",
    concurrency: 2,
    timeoutSec: 300,
    maxRetries: 2,
    targetTotal: 2000,
    expectedDurationSec: 180,
    creditsPerTrack: 5,
    creditsMonthly: 3000,
    defectRate: 0.1,
    styleShares,
    deleteDefectFiles: false,
    ...over,
  };
}

const take = { prompt: "warm lounge, 92 BPM, key of F dorian", title: "Velvet Hour", vocal: false };

/** Запускает генерацию в режиме подставного CLI и гарантированно убирает мусор. */
async function gen(mode: string, over: Partial<AppSettings> = {}, t = take) {
  const cli = makeFakeCli();
  const out = tempDir();
  try {
    const res = await generateWithFmusic(settings({ fmusicCommand: `${cli.command} ${mode}`, ...over }), t, out);
    const argsFile = path.join(out, "_args.json");
    const args: string[] = fs.existsSync(argsFile) ? JSON.parse(fs.readFileSync(argsFile, "utf8")) : [];
    return { res, args, out };
  } finally {
    cli.cleanup();
    fs.rmSync(out, { recursive: true, force: true });
  }
}

/* ---------- разбор командной строки ---------- */

test("splitCommand: простая команда и аргументы", () => {
  assert.deepEqual(splitCommand("fmusic --json"), ["fmusic", "--json"]);
});

test("splitCommand: путь в кавычках не рвётся на пробелах", () => {
  assert.deepEqual(splitCommand('"/opt/my tools/fmusic" --json credits'), ["/opt/my tools/fmusic", "--json", "credits"]);
});

test("splitCommand: одинарные кавычки тоже понимает", () => {
  assert.deepEqual(splitCommand("'C:\\Program Files\\fmusic.exe' --json"), ["C:\\Program Files\\fmusic.exe", "--json"]);
});

/* ---------- runProcess ---------- */

test("runProcess: коды, stdout и stderr доходят без искажений", async () => {
  const cli = makeFakeCli();
  try {
    const r = await runProcess([...splitCommand(cli.command), "stderr", "--json", "generate", "x"], { timeoutMs: 10000 });
    assert.equal(r.code, 1);
    assert.equal(r.spawnError, null);
    assert.equal(r.timedOut, false);
    assert.match(r.stderr, /kaboom/);
  } finally {
    cli.cleanup();
  }
});

test("runProcess: зависший процесс убивается по таймауту", async () => {
  const cli = makeFakeCli();
  try {
    const started = Date.now();
    const r = await runProcess([...splitCommand(cli.command), "sleep", "--sleep-ms", "5000"], { timeoutMs: 300 });
    assert.equal(r.timedOut, true, "таймаут должен быть зафиксирован");
    assert.ok(Date.now() - started < 4000, "процесс обязан умереть, а не дождаться конца сна");
  } finally {
    cli.cleanup();
  }
});

test("runProcess: несуществующая команда даёт spawnError, а не исключение", async () => {
  const r = await runProcess(["/nonexistent/fmusic-cli", "--version"], { timeoutMs: 5000 });
  assert.ok(r.spawnError, "ожидалась ошибка запуска");
  assert.equal(r.code, null);
});

/* ---------- сборка команды ---------- */

test("generateWithFmusic: инструментал получает --instrumental, вокал — нет", async () => {
  const inst = await gen("ok");
  assert.ok(inst.args.includes("--instrumental"));
  const voc = await gen("ok", {}, { ...take, vocal: true });
  assert.ok(!voc.args.includes("--instrumental"), "вокальный трек не должен глушиться флагом");
});

test("generateWithFmusic: промпт, название, формат, модель и таймаут попадают в команду", async () => {
  const { args } = await gen("ok");
  assert.ok(args.includes(take.prompt), "промпт должен передаваться строкой: " + args.join(" "));
  assert.equal(args[args.indexOf("--title") + 1], "Velvet Hour");
  assert.ok(args.includes("--direct"));
  assert.equal(args[args.indexOf("--format") + 1], "wav");
  assert.equal(args[args.indexOf("--model") + 1], "lyria-3.5");
  assert.equal(args[args.indexOf("--timeout") + 1], "300");
  assert.equal(args[args.indexOf("-o") + 1].length > 0, true, "каталог вывода обязателен");
});

/* ---------- успешные ответы ---------- */

test("успех: wav приоритетнее m4a, sidecar читается, clipId и длительность из ответа", async () => {
  const { res } = await gen("json-first");
  assert.equal(res.ok, true);
  assert.equal(res.audioFiles.length, 2);
  assert.ok(res.audioFiles[0].endsWith(".wav"), "первым должен идти wav");
  assert.equal(res.clipId, "clip-1");
  assert.equal(res.durationSec, 120);
});

test("успех: sidecar с метаданными сохраняется", async () => {
  const { res } = await gen("ok");
  assert.deepEqual(res.sidecar, { clip: "clip-1", note: "ok" });
  assert.equal(res.durationSec, 181.5);
});

test("успех без duration_s: длительность не выдумывается", async () => {
  const { res } = await gen("nodur");
  assert.equal(res.ok, true);
  assert.equal(res.durationSec, null);
});

test("битый sidecar не ломает успешную генерацию", async () => {
  const { res } = await gen("bad-sidecar");
  assert.equal(res.ok, true);
  assert.equal(res.sidecar, null);
  assert.equal(res.audioFiles.length, 1);
});

/* ---------- ошибки ---------- */

test("пустой список файлов — временная ошибка (продюсер мог задать вопрос)", async () => {
  const { res } = await gen("nofiles");
  assert.equal(res.ok, false);
  assert.equal(res.retryable, true);
  assert.equal(res.fatal, null);
  assert.match(res.message, /не вернул аудиофайл/i);
});

test("пустой clips — тоже временная ошибка", async () => {
  const { res } = await gen("noclips");
  assert.equal(res.ok, false);
  assert.equal(res.retryable, true);
});

test("не JSON в stdout: понятное сообщение, без повторов", async () => {
  const { res } = await gen("garbage");
  assert.equal(res.ok, false);
  assert.equal(res.retryable, false);
  assert.match(res.message, /код выхода/i);
});

test("ошибка без JSON: берётся последняя строка stderr", async () => {
  const { res } = await gen("stderr");
  assert.equal(res.ok, false);
  assert.match(res.message, /kaboom/);
});

test("флаг retryable из ответа делает ошибку временной", async () => {
  const { res } = await gen("retryable-flag");
  assert.equal(res.ok, false);
  assert.equal(res.retryable, true);
  assert.match(res.message, /model busy/);
});

const codeCases: [number, "credits" | "auth" | "blocked" | null, boolean][] = [
  [37, "credits", false],
  [3, "auth", false],
  [8, "auth", false],
  [9, "auth", false],
  [12, "auth", false],
  [21, "blocked", false],
  [30, null, true],
  [31, null, true],
  [1, null, false],
];

for (const [code, fatal, retryable] of codeCases) {
  test(`код выхода ${code}: fatal=${fatal ?? "нет"}, retryable=${retryable}`, async () => {
    const { res } = await gen(`exit-${code}`);
    assert.equal(res.ok, false);
    assert.equal(res.fatal, fatal);
    assert.equal(res.retryable, retryable);
    assert.ok(res.message.length > 0);
  });
}

test("код из JSON важнее кода процесса: 37 при exit 0 всё равно «кредиты»", async () => {
  const { res } = await gen("json-37");
  assert.equal(res.ok, false);
  assert.equal(res.fatal, "credits");
  assert.equal(res.retryable, false);
});

test("таймаут процесса — временная ошибка, партия не встаёт намертво", async () => {
  // Таймаут процесса в fmusic.ts считается как (timeoutSec + 120) секунд.
  // Отрицательное значение даёт ~200 мс вместо двух минут: ждём по-настоящему, но недолго.
  const started = Date.now();
  const { res } = await gen("sleep", { timeoutSec: -119.8 });
  assert.equal(res.ok, false);
  assert.equal(res.retryable, true, "таймаут должен повторяться, иначе партия просто встанет");
  assert.equal(res.fatal, null);
  assert.match(res.message, /Таймаут/);
  assert.ok(Date.now() - started < 4000, "тест не должен ждать полный сон подставного CLI");
});

test("нет команды fmusic — внятная ошибка вместо падения", async () => {
  const res = await generateWithFmusic(settings({ fmusicCommand: "/nonexistent/fmusic-cli" }), take, tempDir());
  assert.equal(res.ok, false);
  assert.match(res.message, /Не удалось запустить fmusic/);
  assert.equal(res.fatal, null);
});

/* ---------- кредиты и аккаунт ---------- */

test("getCredits: вложенный и плоский формат ответа", async () => {
  const cli = makeFakeCli();
  try {
    const nested = await getCredits(settings({ fmusicCommand: `${cli.command} ok` }));
    assert.equal(nested, 1234);
    const flat = await getCredits(settings({ fmusicCommand: `${cli.command} credits-flat` }));
    assert.equal(flat, 777);
  } finally {
    cli.cleanup();
  }
});

test("getCredits: сбой CLI — null, а не исключение", async () => {
  const cli = makeFakeCli();
  try {
    assert.equal(await getCredits(settings({ fmusicCommand: `${cli.command} credits-bad` })), null);
  } finally {
    cli.cleanup();
  }
});

test("getAccount: успешный ответ отдаёт почту, тариф и кредиты", async () => {
  const cli = makeFakeCli();
  try {
    const acc = await getAccount(settings({ fmusicCommand: `${cli.command} ok` }));
    assert.equal(acc.ok, true);
    assert.equal(acc.email, "guest@example.com");
    assert.equal(acc.tier, "plus");
    assert.equal(acc.credits, 4321);
  } finally {
    cli.cleanup();
  }
});

test("getAccount: истёкшая сессия — текст ошибки и подсказка", async () => {
  const cli = makeFakeCli();
  try {
    const acc = await getAccount(settings({ fmusicCommand: `${cli.command} auth-bad` }));
    assert.equal(acc.ok, false);
    assert.match(acc.error ?? "", /session expired/);
    assert.match(acc.error ?? "", /fmusic auth login/);
  } finally {
    cli.cleanup();
  }
});

/* ---------- движок ---------- */

test("getEngine: установленный CLI доступен, версия прочитана", async () => {
  const cli = makeFakeCli();
  try {
    const e = await getEngine(settings({ fmusicCommand: `${cli.command} ok` }));
    assert.equal(e.mode, "fmusic");
    assert.equal(e.available, true);
    assert.equal(e.version, "0.2.0");
  } finally {
    cli.cleanup();
  }
});

test("getEngine: нет CLI при engine=fmusic — недоступен с подсказкой", async () => {
  const e = await getEngine(settings({ fmusicCommand: "/nonexistent/fmusic-cli", engine: "fmusic" }));
  assert.equal(e.mode, "fmusic");
  assert.equal(e.available, false);
  assert.match(e.reason ?? "", /uv tool install flowmusic-cli/);
});

test("getEngine: engine=auto без CLI уходит в демо-режим", async () => {
  const e = await getEngine(settings({ fmusicCommand: "/nonexistent/fmusic-cli", engine: "auto" }));
  assert.equal(e.mode, "demo");
  assert.equal(e.available, false);
});

test("getEngine: явный демо-режим не зависит от CLI", async () => {
  const e = await getEngine(settings({ fmusicCommand: "/nonexistent/fmusic-cli", engine: "demo" }));
  assert.equal(e.mode, "demo");
  assert.equal(e.available, true);
});
