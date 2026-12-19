import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { AUDIO_MIME } from "@/lib/server/files";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Отдаёт аудиофайл трека с поддержкой Range (перемотка в плеере). ?download=1 — как вложение. */
export async function GET(req: Request, ctx: Ctx) {
  const id = Number((await ctx.params).id);
  const [row] = await db.select({ filePath: tracks.filePath }).from(tracks).where(eq(tracks.id, id));
  const file = row?.filePath;
  if (!file || !fs.existsSync(file)) return new Response("Файл не найден", { status: 404 });

  const size = fs.statSync(file).size;
  const mime = AUDIO_MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  const download = new URL(req.url).searchParams.get("download") === "1";
  const headers: Record<string, string> = {
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=600",
  };
  if (download) headers["Content-Disposition"] = `attachment; filename="${path.basename(file)}"`;

  const range = req.headers.get("range");
  let start = 0;
  let end = size - 1;
  let status = 200;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      if (m[1] !== "") start = Number(m[1]);
      if (m[2] !== "") end = Number(m[2]);
      if (m[1] === "" && m[2] !== "") {
        start = Math.max(0, size - Number(m[2]));
        end = size - 1;
      }
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      }
      end = Math.min(end, size - 1);
      status = 206;
      headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    }
  }
  headers["Content-Length"] = String(end - start + 1);
  const stream = fs.createReadStream(file, { start, end });
  return new Response(Readable.toWeb(stream) as unknown as ReadableStream, { status, headers });
}
