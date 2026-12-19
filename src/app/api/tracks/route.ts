import { errMessage, fail, json } from "@/lib/server/http";
import { listTracks } from "@/lib/server/state";

export const dynamic = "force-dynamic";

/** GET /api/tracks?batchId=3  |  ?scope=library  |  ?status=review,approved */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const batchId = url.searchParams.get("batchId");
    const scope = url.searchParams.get("scope");
    const status = url.searchParams.get("status");
    const tracks = await listTracks({
      batchId: batchId ? Number(batchId) : undefined,
      status: scope === "library" ? ["approved"] : status ? status.split(",") : undefined,
    });
    return json({ tracks });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
