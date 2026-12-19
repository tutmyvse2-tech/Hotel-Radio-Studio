import { errMessage, fail, json } from "@/lib/server/http";
import { computeState } from "@/lib/server/state";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json(await computeState());
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
