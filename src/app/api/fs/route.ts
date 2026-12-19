import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { errMessage, fail, json, readBody } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

function nearestExisting(p: string): string {
  let cur = path.resolve(p);
  for (let i = 0; i < 64; i++) {
    try {
      if (fs.statSync(cur).isDirectory()) return cur;
    } catch {
      /* поднимаемся выше */
    }
    const up = path.dirname(cur);
    if (up === cur) break;
    cur = up;
  }
  return os.homedir();
}

/** Серверный обзор папок для выбора каталога хранения: GET /api/fs?path=... */
export async function GET(req: Request) {
  try {
    const q = new URL(req.url).searchParams.get("path");
    const start = q && q.trim() ? q : (await getSettings()).rootDir;
    const dir = nearestExisting(start);
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      /* нет прав на чтение */
    }
    const dirs = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => ({ name: e.name, path: path.join(dir, e.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, "ru"))
      .slice(0, 500);
    let writable = true;
    try {
      fs.accessSync(dir, fs.constants.W_OK);
    } catch {
      writable = false;
    }
    const parent = path.dirname(dir) === dir ? null : path.dirname(dir);
    const drives: string[] = [];
    if (process.platform === "win32") {
      for (let c = 65; c <= 90; c++) {
        const d = `${String.fromCharCode(c)}:\\`;
        if (fs.existsSync(d)) drives.push(d);
      }
    }
    return json({ path: dir, parent, dirs, writable, home: os.homedir(), drives });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}

/** POST /api/fs { path, name } — создаёт подпапку. */
export async function POST(req: Request) {
  try {
    const body = await readBody<{ path?: string; name?: string }>(req);
    if (!body.path || !body.name) return fail("Нужны path и name");
    if (/[\\/:*?"<>|]/.test(body.name)) return fail("Недопустимые символы в имени папки");
    const target = path.join(path.resolve(body.path), body.name.trim());
    fs.mkdirSync(target, { recursive: true });
    return json({ path: target });
  } catch (e) {
    return fail(errMessage(e), 400);
  }
}
