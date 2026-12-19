import fs from "node:fs";
import path from "node:path";
import { slugify } from "@/lib/format";

export function trackBaseName(t: { code: string; style: string; zone: string; daypart: string; title: string }): string {
  return `${t.code}__${t.style}__${t.zone}__${t.daypart}__${slugify(t.title)}`;
}

export function batchDirName(number: number, date: Date, tag?: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const t = `${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `B${String(number).padStart(3, "0")}_${d}_${t}${tag ? `_${tag}` : ""}`;
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

export function moveFile(src: string, dest: string): void {
  ensureDir(path.dirname(dest));
  try {
    fs.renameSync(src, dest);
  } catch {
    fs.copyFileSync(src, dest);
    fs.unlinkSync(src);
  }
}

export function safeUnlink(p: string | null | undefined): void {
  if (!p) return;
  try {
    fs.unlinkSync(p);
  } catch {
    /* файла уже нет */
  }
}

/**
 * Удаляет каталог, не выходя за пределы `root` (если он передан).
 *
 * Без проверки достаточно одной ошибки в пути, чтобы рекурсивное удаление
 * унесло чужую папку — например, весь корень музыки или домашний каталог.
 * Отказываемся удалять сам `root` и всё, что лежит вне него.
 */
export function safeRmDir(p: string, root?: string): void {
  if (!p) return;
  const target = path.resolve(p);
  if (root) {
    const base = path.resolve(root);
    const rel = path.relative(base, target);
    const inside = rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
    if (!inside) return;
  }
  try {
    fs.rmSync(target, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}

function wavDurationFromFile(file: string): number | null {
  const fd = fs.openSync(file, "r");
  try {
    const total = fs.fstatSync(fd).size;
    const head = Buffer.alloc(Math.min(65536, total));
    fs.readSync(fd, head, 0, head.length, 0);
    if (head.length < 44 || head.toString("ascii", 0, 4) !== "RIFF") return null;
    let pos = 12;
    let byteRate = 0;
    while (pos + 8 <= head.length) {
      const id = head.toString("ascii", pos, pos + 4);
      const size = head.readUInt32LE(pos + 4);
      if (id === "fmt ") byteRate = head.readUInt32LE(pos + 16);
      if (id === "data") return byteRate > 0 ? (total - (pos + 8)) / byteRate : null;
      pos += 8 + size + (size % 2);
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

function mp4Duration(buf: Buffer): number | null {
  const idx = buf.indexOf("mvhd");
  if (idx < 0 || idx + 28 > buf.length) return null;
  const version = buf[idx + 4];
  if (version === 1) {
    const timescale = buf.readUInt32BE(idx + 24);
    const dur = Number(buf.readBigUInt64BE(idx + 28));
    return timescale ? dur / timescale : null;
  }
  const timescale = buf.readUInt32BE(idx + 16);
  const dur = buf.readUInt32BE(idx + 20);
  return timescale ? dur / timescale : null;
}

/** Длительность аудиофайла в секундах (wav / m4a). */
export function audioDuration(file: string): number | null {
  try {
    const ext = path.extname(file).toLowerCase();
    if (ext === ".wav") return wavDurationFromFile(file);
    if (ext === ".m4a" || ext === ".mp4" || ext === ".aac") return mp4Duration(fs.readFileSync(file));
  } catch {
    /* ignore */
  }
  return null;
}

export const AUDIO_MIME: Record<string, string> = {
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};
