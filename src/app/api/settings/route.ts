import fs from "node:fs";
import path from "node:path";
import { ensureDir } from "@/lib/server/files";
import { getEngine } from "@/lib/server/fmusic";
import { errMessage, fail, json, readBody } from "@/lib/server/http";
import { defaultSettings, getSettings, saveSettings } from "@/lib/server/settings";
import type { AppSettings } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return json({ settings: await getSettings(), defaults: defaultSettings() });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}

export async function PUT(req: Request) {
  try {
    const patch = await readBody<Partial<AppSettings>>(req);
    if (patch.rootDir) {
      const dir = path.resolve(String(patch.rootDir));
      try {
        ensureDir(dir);
        fs.accessSync(dir, fs.constants.W_OK);
      } catch {
        return fail(`Папка недоступна для записи: ${dir}`);
      }
      patch.rootDir = dir;
    }
    const settings = await saveSettings(patch);
    const engine = await getEngine(settings, true);
    return json({ settings, engine });
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
