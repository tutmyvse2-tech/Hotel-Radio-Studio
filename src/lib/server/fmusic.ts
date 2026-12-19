/**
 * Обёртка над flowmusic-cli 0.2.0 (команда `fmusic`).
 * Используемые команды:
 *   fmusic --json generate "<prompt>" [--instrumental] --direct -n 1 --title "<name>"
 *          [--model M] --format wav|m4a|both -o <dir> --timeout N
 *   fmusic --json credits
 *   fmusic --json auth status
 * Коды выхода: 3 — сессия истекла, 12 — ошибка входа, 21 — заблокировано политикой, 37 — кредиты закончились.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { audioDuration } from "./files";
import type { AppSettings, EngineInfo, FmusicAccount } from "@/lib/types";

export function splitCommand(cmd: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cmd))) out.push(m[1] ?? m[2] ?? m[3]);
  return out.length ? out : ["fmusic"];
}

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
  spawnError: string | null;
  timedOut: boolean;
}

export function runProcess(command: string[], opts: { timeoutMs: number; cwd?: string }): Promise<RunResult> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;
    const [bin, ...args] = command;
    const done = (r: RunResult) => {
      if (!settled) {
        settled = true;
        resolve(r);
      }
    };
    try {
      const child = spawn(bin, args, {
        cwd: opts.cwd,
        env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1", NO_COLOR: "1" },
        windowsHide: true,
      });
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill("SIGKILL");
      }, opts.timeoutMs);
      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString("utf8");
      });
      child.stderr.on("data", (d: Buffer) => {
        stderr += d.toString("utf8");
        if (stderr.length > 20000) stderr = stderr.slice(-20000);
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        done({ code: null, stdout, stderr, spawnError: e.message, timedOut });
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        done({ code, stdout, stderr, spawnError: null, timedOut });
      });
    } catch (e) {
      done({ code: null, stdout, stderr, spawnError: e instanceof Error ? e.message : String(e), timedOut });
    }
  });
}

function baseArgs(s: AppSettings): string[] {
  return [...splitCommand(s.fmusicCommand), "--json", ...(s.profile ? ["--profile", s.profile] : [])];
}

function parseJsonOut(stdout: string): Record<string, unknown> | null {
  const lines = stdout.trim().split(/\r?\n/).reverse();
  for (const line of lines) {
    const t = line.trim();
    if (t.startsWith("{")) {
      try {
        return JSON.parse(t) as Record<string, unknown>;
      } catch {
        /* следующая строка */
      }
    }
  }
  return null;
}

let engineCache: { at: number; key: string; info: EngineInfo } | null = null;

export async function getEngine(s: AppSettings, force = false): Promise<EngineInfo> {
  if (s.engine === "demo") {
    return { mode: "demo", available: true, version: null, reason: "Выбран демо-режим" };
  }
  const key = `${s.engine}|${s.fmusicCommand}`;
  if (!force && engineCache && engineCache.key === key && Date.now() - engineCache.at < 30000) return engineCache.info;

  const r = await runProcess([...splitCommand(s.fmusicCommand), "--version"], { timeoutMs: 20000 });
  let info: EngineInfo;
  if (r.spawnError || r.code !== 0) {
    const reason = `Команда «${s.fmusicCommand}» не найдена. Установите: uv tool install flowmusic-cli, затем fmusic auth login.`;
    info =
      s.engine === "fmusic"
        ? { mode: "fmusic", available: false, version: null, reason }
        : { mode: "demo", available: false, version: null, reason };
  } else {
    info = { mode: "fmusic", available: true, version: r.stdout.trim() || null, reason: null };
  }
  engineCache = { at: Date.now(), key, info };
  return info;
}

export async function getCredits(s: AppSettings): Promise<number | null> {
  const r = await runProcess([...baseArgs(s), "credits"], { timeoutMs: 60000 });
  if (r.spawnError || r.code !== 0) return null;
  const j = parseJsonOut(r.stdout) as { data?: { data?: { credits_remaining?: number }; credits_remaining?: number } } | null;
  const v = j?.data?.data?.credits_remaining ?? j?.data?.credits_remaining;
  return typeof v === "number" ? v : null;
}

export async function getAccount(s: AppSettings): Promise<FmusicAccount> {
  const r = await runProcess([...baseArgs(s), "auth", "status"], { timeoutMs: 60000 });
  if (r.spawnError) return { ok: false, error: `Команда не запускается: ${r.spawnError}` };
  const j = parseJsonOut(r.stdout) as {
    status?: string;
    data?: { email?: string; subscription?: { subscription_tier?: string; type?: string }; credits?: { credits_remaining?: number } };
    error?: { detail?: string; hint?: string };
  } | null;
  if (r.code !== 0 || !j || j.status !== "ok") {
    const detail = j?.error?.detail ?? (r.stderr.trim().split("\n").pop() || `код выхода ${r.code}`);
    return { ok: false, error: `${detail}${j?.error?.hint ? ` — ${j.error.hint}` : ""}` };
  }
  return {
    ok: true,
    email: j.data?.email ?? null,
    tier: j.data?.subscription?.subscription_tier ?? j.data?.subscription?.type ?? null,
    credits: j.data?.credits?.credits_remaining ?? null,
  };
}

export function startLogin(s: AppSettings): { started: boolean; error?: string } {
  try {
    const [bin, ...args] = [...splitCommand(s.fmusicCommand), ...(s.profile ? ["--profile", s.profile] : []), "auth", "login"];
    const child = spawn(bin, args, { detached: true, stdio: "ignore", windowsHide: false });
    child.on("error", () => undefined);
    child.unref();
    return { started: true };
  } catch (e) {
    return { started: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export interface FmusicGenResult {
  ok: boolean;
  audioFiles: string[];
  clipId: string | null;
  durationSec: number | null;
  sidecar: Record<string, unknown> | null;
  message: string;
  retryable: boolean;
  fatal: "credits" | "auth" | "blocked" | null;
}

export async function generateWithFmusic(
  s: AppSettings,
  t: { prompt: string; title: string; vocal: boolean },
  outDir: string,
): Promise<FmusicGenResult> {
  const args = [...baseArgs(s), "generate", t.prompt];
  if (!t.vocal) args.push("--instrumental");
  if (s.direct) args.push("--direct", "-n", "1", "--title", t.title);
  if (s.model) args.push("--model", s.model);
  args.push("--format", s.format, "-o", outDir, "--timeout", String(s.timeoutSec));

  const r = await runProcess(args, { timeoutMs: (s.timeoutSec + 120) * 1000 });
  const fail = (message: string, retryable = false, fatal: FmusicGenResult["fatal"] = null): FmusicGenResult => ({
    ok: false, audioFiles: [], clipId: null, durationSec: null, sidecar: null, message, retryable, fatal,
  });

  if (r.spawnError) return fail(`Не удалось запустить fmusic: ${r.spawnError}`);
  if (r.timedOut) return fail("Таймаут генерации", true);

  const j = parseJsonOut(r.stdout) as {
    status?: string;
    data?: { clips?: { id?: string; duration_s?: number | null; files?: string[] }[] };
    error?: { detail?: string; hint?: string; retryable?: boolean; exit_code?: number };
  } | null;

  if (r.code !== 0 || !j || j.status !== "ok") {
    const code = j?.error?.exit_code ?? r.code;
    const detail = j?.error?.detail ?? (r.stderr.trim().split("\n").pop() || `код выхода ${r.code}`);
    if (code === 37) return fail(`Закончились кредиты: ${detail}`, false, "credits");
    if (code === 3 || code === 8 || code === 9 || code === 12) {
      return fail(`Нужен вход в аккаунт или нет доступа (fmusic auth login): ${detail}`, false, "auth");
    }
    if (code === 21) return fail(`Промпт отклонён политикой: ${detail}`, false, "blocked");
    return fail(detail, j?.error?.retryable ?? (code === 30 || code === 31));
  }

  const clip = j.data?.clips?.[0];
  const files = (clip?.files ?? []).filter((f) => /\.(wav|m4a|mp3)$/i.test(f));
  if (!clip || !files.length) return fail("fmusic не вернул аудиофайл (продюсер мог задать вопрос)", true);

  files.sort((a, b) => (a.endsWith(".wav") ? -1 : 0) - (b.endsWith(".wav") ? -1 : 0));
  const sidecarPath = (clip.files ?? []).find((f) => f.endsWith(".json"));
  let sidecar: Record<string, unknown> | null = null;
  if (sidecarPath) {
    try {
      sidecar = JSON.parse(fs.readFileSync(sidecarPath, "utf8")) as Record<string, unknown>;
    } catch {
      sidecar = null;
    }
  }
  const dur = typeof clip.duration_s === "number" && clip.duration_s > 0 ? clip.duration_s : audioDuration(path.resolve(files[0]));
  return { ok: true, audioFiles: files, clipId: clip.id ?? null, durationSec: dur, sidecar, message: "ok", retryable: false, fatal: null };
}
