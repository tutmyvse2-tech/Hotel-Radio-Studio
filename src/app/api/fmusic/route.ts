import { getAccount, getEngine, startLogin } from "@/lib/server/fmusic";
import { errMessage, fail, json, readBody } from "@/lib/server/http";
import { getSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

/** GET — состояние движка и аккаунта Flow Music (email, тариф, кредиты). */
export async function GET() {
  try {
    const settings = await getSettings();
    const engine = await getEngine(settings, true);
    if (engine.mode !== "fmusic" || !engine.available) return json({ engine, account: null });
    const account = await getAccount(settings);
    return json({ engine, account });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}

/** POST { action: "login" } — открывает окно входа Google на машине, где запущен сервер. */
export async function POST(req: Request) {
  try {
    const body = await readBody<{ action?: string }>(req);
    if (body.action !== "login") return fail("Неизвестное действие");
    const settings = await getSettings();
    const engine = await getEngine(settings, true);
    if (!engine.available) return fail(engine.reason ?? "fmusic не найден", 409);
    return json(startLogin(settings));
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
