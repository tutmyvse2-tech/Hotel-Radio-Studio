import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { tracks } from "@/db/schema";
import { deleteBatch, removeTrackFiles, retryFailed, setBatchStatus } from "@/lib/server/batches";
import { errMessage, fail, json, readBody } from "@/lib/server/http";
import { writeBatchFiles } from "@/lib/server/manifest";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const id = Number((await ctx.params).id);
    const body = await readBody<{ action?: "pause" | "resume" | "retry" | "purge-defects" }>(req);
    switch (body.action) {
      case "pause":
        await setBatchStatus(id, "paused");
        return json({ ok: true });
      case "resume":
        await setBatchStatus(id, "running");
        return json({ ok: true });
      case "retry": {
        const n = await retryFailed(id);
        return json({ ok: true, retried: n });
      }
      case "purge-defects": {
        const rows = await db
          .select()
          .from(tracks)
          .where(and(eq(tracks.batchId, id), eq(tracks.status, "defect"), isNotNull(tracks.filePath)));
        for (const r of rows) {
          removeTrackFiles(r.filePath);
          await db
            .update(tracks)
            .set({ filePath: null, fileSize: null, fileFormat: null, updatedAt: new Date() })
            .where(eq(tracks.id, r.id));
        }
        await writeBatchFiles(id);
        return json({ ok: true, removed: rows.length });
      }
      default:
        return fail("Неизвестное действие");
    }
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  try {
    const id = Number((await ctx.params).id);
    const files = new URL(req.url).searchParams.get("files") === "1";
    await deleteBatch(id, files);
    return json({ ok: true });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
