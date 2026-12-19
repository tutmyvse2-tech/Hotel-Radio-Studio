/**
 * Подставной fmusic для тестов.
 *
 * Пишется во временный каталог как отдельный .mjs-скрипт и запускается так же,
 * как настоящий CLI: `node fmusic.mjs <режим> --json generate "<промпт>" -o <папка>`.
 * Режим задаётся вторым аргументом команды (в настройках fmusicCommand), поэтому
 * тесты не зависят от переменных окружения и порядка выполнения.
 *
 * Режимы:
 *   ok            — успех: wav + m4a + sidecar.json, длительность 181.5
 *   nodur         — успех без duration_s (длительность считается по файлу)
 *   json-first    — успех, m4a указан раньше wav (проверяем сортировку)
 *   nofiles       — clips есть, но без аудиофайлов
 *   noclips       — пустой clips
 *   bad-sidecar   — аудио есть, sidecar.json битый
 *   garbage       — не JSON в stdout
 *   stderr        — код 1 без JSON, текст ошибки в stderr
 *   retryable-flag— код 1, но error.retryable = true
 *   exit-N        — код N и JSON с error.exit_code = N
 *   json-N        — процесс завершился кодом 0, но JSON сообщает код N
 *   sleep         — спит --sleep-ms миллисекунд (для проверки таймаута)
 *   slow:<ms>     — спит ms миллисекунд и отвечает успехом (для проверки параллелизма)
 *   flaky:<n>     — первые n вызовов отвечают кодом 30, дальше успех (для повторов)
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const FAKE_SOURCE = String.raw`
import fs from "node:fs";
import path from "node:path";

const mode = process.argv[2] ?? "ok";
const args = process.argv.slice(3);
const has = (n) => args.includes(n);
const val = (n, d) => { const i = args.indexOf(n); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const say = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");

if (has("--version")) { process.stdout.write("0.2.0\n"); process.exit(0); }

if (has("credits")) {
  if (mode === "credits-bad") { process.stderr.write("credits: not authorized\n"); process.exit(1); }
  if (mode === "credits-flat") { say({ status: "ok", data: { credits_remaining: 777 } }); process.exit(0); }
  say({ status: "ok", data: { data: { credits_remaining: 1234 } } });
  process.exit(0);
}

if (has("auth")) {
  if (mode === "auth-bad") {
    say({ status: "error", error: { detail: "session expired", hint: "fmusic auth login" } });
    process.exit(3);
  }
  say({ status: "ok", data: { email: "guest@example.com", subscription: { subscription_tier: "plus" }, credits: { credits_remaining: 4321 } } });
  process.exit(0);
}

const dir = val("-o", ".");
fs.mkdirSync(dir, { recursive: true });
const put = (name, body) => { const p = path.join(dir, name); fs.writeFileSync(p, body); return p; };

// След для проверки собранной команды — только если указан каталог вывода,
// иначе тесты разбрасывали бы файлы по текущему каталогу.
if (has("-o")) fs.writeFileSync(path.join(dir, "_args.json"), JSON.stringify(args), "utf8");

const wav = () => put("take.wav", Buffer.from("RIFF0000WAVEfmt "));
const m4a = () => put("take.m4a", Buffer.from("m4a"));
const sidecar = () => put("take.json", JSON.stringify({ clip: "clip-1", note: "ok" }));
const badSidecar = () => put("take.json", "{ not json");
const okPayload = (files, duration) => ({ status: "ok", data: { clips: [{ id: "clip-1", duration_s: duration, files }] } });

// Медленный успех: нужен, чтобы застать несколько треков в работе одновременно.
if (mode.startsWith("slow:")) {
  await new Promise((r) => setTimeout(r, Number(mode.split(":")[1] || 600)));
  say(okPayload([wav(), m4a(), sidecar()], 180));
  process.exit(0);
}

// Первые n вызовов — временная ошибка 30, дальше успех. Счётчик живёт в каталоге вывода,
// то есть переживает перезапуски CLI между попытками.
if (mode.startsWith("flaky:")) {
  const limit = Number(mode.split(":")[1] || 1);
  const counter = path.join(dir, "_try.txt");
  const n = fs.existsSync(counter) ? Number(fs.readFileSync(counter, "utf8")) + 1 : 1;
  fs.writeFileSync(counter, String(n));
  if (n <= limit) {
    say({ status: "error", error: { detail: "model busy, попытка " + n, exit_code: 30 } });
    process.exit(30);
  }
  say(okPayload([wav(), m4a(), sidecar()], 180));
  process.exit(0);
}

switch (mode) {
  case "ok": say(okPayload([wav(), m4a(), sidecar()], 181.5)); process.exit(0);
  case "nodur": say(okPayload([wav()], null)); process.exit(0);
  case "json-first": say(okPayload([m4a(), wav()], 120)); process.exit(0);
  case "nofiles": say(okPayload([], 100)); process.exit(0);
  case "noclips": say({ status: "ok", data: { clips: [] } }); process.exit(0);
  case "bad-sidecar": say(okPayload([wav(), badSidecar()], 60)); process.exit(0);
  case "garbage": process.stdout.write("this is not json at all\n"); process.exit(0);
  case "stderr": process.stderr.write("fatal: kaboom\n"); process.exit(1);
  case "retryable-flag": say({ status: "error", error: { detail: "model busy", retryable: true } }); process.exit(1);
  case "sleep": await new Promise((r) => setTimeout(r, Number(val("--sleep-ms", 5000)))); process.exit(0);
  default: {
    const em = /^exit-(\d+)$/.exec(mode);
    if (em) {
      const code = Number(em[1]);
      say({ status: "error", error: { detail: "провал с кодом " + code, exit_code: code } });
      process.exit(code);
    }
    const jm = /^json-(\d+)$/.exec(mode);
    if (jm) {
      const code = Number(jm[1]);
      say({ status: "error", error: { detail: "json-код " + code, exit_code: code } });
      process.exit(0);
    }
    say({ status: "error", error: { detail: "неизвестный режим " + mode } });
    process.exit(2);
  }
}
`;

/** Создаёт скрипт во временном каталоге. Возвращает префикс команды и уборщик. */
export function makeFakeCli(): { command: string; cleanup: () => void } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fake-fmusic-"));
  const file = path.join(dir, "fmusic.mjs");
  fs.writeFileSync(file, FAKE_SOURCE, "utf8");
  return {
    command: `${process.execPath} ${file}`,
    cleanup: () => {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* уже удалён */
      }
    },
  };
}

/** Временный каталог под вывод «генерации». */
export function tempDir(prefix = "fm-out-"): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}
