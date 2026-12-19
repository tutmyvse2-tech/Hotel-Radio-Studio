import { spawn } from "node:child_process";
import path from "node:path";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { batches, tracks } from "@/db/schema";
import { DEFECT_REASONS } from "@/lib/catalog";
import { buildPrompt, hardenSpec } from "@/lib/promptgen";
import { removeTrackFiles, sanitizeSpec } from "@/lib/server/batches";
import { errMessage, fail, json, readBody } from "@/lib/server/http";
import { writeBatchFiles, writeTrackMeta } from "@/lib/server/manifest";
import { kick } from "@/lib/server/runner";
import { toTrackDTO } from "@/lib/server/serialize";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

interface Body {
  action?: "rate" | "defect" | "unreview" | "edit" | "regenerate" | "reveal";
  rating?: number;
  reason?: string;
  prompt?: string;
  notes?: string;
  clean?: boolean;
}

function reveal(file: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const [cmd, args] =
        process.platform === "darwin"
          ? ["open", ["-R", file]]
          : process.platform === "win32"
            ? ["explorer.exe", [`/select,${file}`]]
            : ["xdg-open", [path.dirname(file)]];
      const child = spawn(/* turbopackIgnore: true */ cmd as string, args as string[], { detached: true, stdio: "ignore" });
      child.on("error", () => resolve(false));
      child.unref();
      setTimeout(() => resolve(true), 400);
    } catch {
      resolve(false);
    }
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  try {
    const id = Number((await ctx.params).id);
    const body = await readBody<Body>(req);
    const [row] = await db.select().from(tracks).where(eq(tracks.id, id));
    if (!row) return fail("Трек не найден", 404);
    const [batch] = await db.select().from(batches).where(eq(batches.id, row.batchId));
    const reviewable = !!row.filePath && ["review", "approved", "defect"].includes(row.status);
    const now = new Date();
    let updated = row;

    switch (body.action) {
      case "rate": {
        const rating = Math.round(Number(body.rating));
        if (!(rating >= 1 && rating <= 5)) return fail("Оценка от 1 до 5");
        if (!reviewable) return fail("Трек ещё не сгенерирован", 409);
        [updated] = await db
          .update(tracks)
          .set({ status: "approved", rating, defectReason: null, reviewedAt: now, updatedAt: now })
          .where(eq(tracks.id, id))
          .returning();
        break;
      }
      case "defect": {
        if (!reviewable) return fail("Трек ещё не сгенерирован", 409);
        const reason = DEFECT_REASONS.some((r) => r.id === body.reason) ? body.reason! : "other";
        [updated] = await db
          .update(tracks)
          .set({ status: "defect", rating: null, defectReason: reason, reviewedAt: now, updatedAt: now })
          .where(eq(tracks.id, id))
          .returning();
        break;
      }
      case "unreview": {
        if (!reviewable) return fail("Нечего возвращать", 409);
        [updated] = await db
          .update(tracks)
          .set({ status: "review", rating: null, defectReason: null, reviewedAt: null, updatedAt: now })
          .where(eq(tracks.id, id))
          .returning();
        break;
      }
      case "edit": {
        const patch: Partial<typeof tracks.$inferInsert> = { updatedAt: now };
        if (typeof body.prompt === "string" && body.prompt.trim()) patch.prompt = body.prompt.trim().slice(0, 3000);
        if (typeof body.notes === "string") patch.notes = body.notes.slice(0, 1000) || null;
        [updated] = await db.update(tracks).set(patch).where(eq(tracks.id, id)).returning();
        break;
      }
      case "regenerate": {
        if (row.status === "generating") return fail("Трек сейчас генерируется", 409);
        const patch: Partial<typeof tracks.$inferInsert> = {
          status: "queued",
          filePath: null,
          fileFormat: null,
          fileSize: null,
          durationSec: null,
          clipId: null,
          rating: null,
          defectReason: null,
          reviewedAt: null,
          generatedAt: null,
          error: null,
          updatedAt: now,
        };
        if (body.clean) {
          const spec = hardenSpec(sanitizeSpec(row.spec));
          patch.spec = spec as unknown as Record<string, unknown>;
          patch.drums = spec.drums;
          patch.bass = spec.bass;
          patch.promptLevel = spec.level;
          patch.prompt = buildPrompt(spec);
        }
        removeTrackFiles(row.filePath);
        [updated] = await db.update(tracks).set(patch).where(eq(tracks.id, id)).returning();
        await db.update(batches).set({ status: "running", finishedAt: null }).where(eq(batches.id, row.batchId));
        kick();
        break;
      }
      case "reveal": {
        if (!row.filePath) return fail("Файла нет", 404);
        const ok = await reveal(row.filePath);
        return json({ ok, path: row.filePath });
      }
      default:
        return fail("Неизвестное действие");
    }

    writeTrackMeta(updated, batch?.number ?? 0);
    void writeBatchFiles(row.batchId);
    return json({ track: toTrackDTO(updated, batch?.number ?? 0) });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  try {
    const id = Number((await ctx.params).id);
    const [row] = await db.select().from(tracks).where(eq(tracks.id, id));
    if (!row) return json({ ok: true });
    removeTrackFiles(row.filePath);
    await db.delete(tracks).where(eq(tracks.id, id));
    void writeBatchFiles(row.batchId);
    return json({ ok: true });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
