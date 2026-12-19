import { DAYPART_BY_ID, STYLE_BY_ID, ZONE_BY_ID, type DaypartId, type StyleId, type ZoneId } from "@/lib/catalog";
import { lintPrompt, type BatchParams } from "@/lib/promptgen";
import { createBatch, previewBatch } from "@/lib/server/batches";
import { checkLaunchCredits } from "@/lib/server/credit-guard";
import { errMessage, fail, json, readBody } from "@/lib/server/http";

export const dynamic = "force-dynamic";

interface Body {
  preview?: boolean;
  params?: Partial<BatchParams>;
  items?: { title: string; spec: unknown; energy?: number }[];
}

function cleanParams(p: Partial<BatchParams> | undefined): BatchParams {
  const count = Math.min(200, Math.max(1, Math.floor(Number(p?.count) || 10)));
  return {
    count,
    styles: (p?.styles ?? []).filter((s): s is StyleId => s in STYLE_BY_ID),
    zones: (p?.zones ?? []).filter((z): z is ZoneId => z in ZONE_BY_ID),
    dayparts: (p?.dayparts ?? []).filter((d): d is DaypartId => d in DAYPART_BY_ID),
    vocalShare: Math.min(0.5, Math.max(0, Number(p?.vocalShare ?? 0.1))),
    allowNoDrums: p?.allowNoDrums !== false,
    seed: p?.seed != null ? Number(p.seed) : undefined,
  };
}

/** POST /api/batches  { preview: true, params }  → список промптов без сохранения;  иначе создаёт партию. */
export async function POST(req: Request) {
  try {
    const body = await readBody<Body>(req);
    const params = cleanParams(body.params);
    if (body.preview) {
      const res = await previewBatch(params);
      return json({
        seed: res.seed,
        startNumber: res.startNumber,
        items: res.items.map((it, i) => ({
          ...it,
          code: `LF-${String(res.startNumber + i).padStart(4, "0")}`,
          lint: lintPrompt(it.prompt, it.spec.style),
        })),
      });
    }
    // Запрет на запуск без кредитов: до создания партии, чтобы не оставлять мусор в БД.
    const tracks = Array.isArray(body.items) && body.items.length ? body.items.length : params.count;
    const check = await checkLaunchCredits(tracks);
    if (check.blocked) {
      return json({ error: check.reason, blocked: true, estimate: check.estimate }, 409);
    }

    const created = await createBatch({ params, items: body.items });
    return json({ ...created, estimate: check.estimate }, 201);
  } catch (e) {
    return fail(errMessage(e), 500);
  }
}
