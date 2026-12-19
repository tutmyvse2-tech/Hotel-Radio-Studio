/**
 * Проверка кредитов перед созданием партии.
 *
 * Запрет живёт на сервере, а не только в кнопке: иначе партию можно запустить
 * запросом в обход интерфейса и выжечь остаток счёта.
 */
import { canLaunch, estimateCredits, type CreditsEstimate } from "@/lib/credits";
import { getCredits, getEngine } from "./fmusic";
import { getSettings } from "./settings";

export interface LaunchCheck {
  estimate: CreditsEstimate;
  blocked: boolean;
  reason: string;
}

/** Столько ждём ответ fmusic про остаток; не успел — считаем по месячному лимиту. */
const CREDITS_DEADLINE_MS = 5000;

async function quickCredits(settings: Awaited<ReturnType<typeof getSettings>>): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      getCredits(settings),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), CREDITS_DEADLINE_MS);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Сколько будет стоить партия из `tracks` треков и можно ли её запускать. */
export async function checkLaunchCredits(tracks: number): Promise<LaunchCheck> {
  const settings = await getSettings();
  const engine = await getEngine(settings);
  const demo = engine.mode === "demo";
  const remaining = demo ? null : await quickCredits(settings);

  const estimate = estimateCredits({
    tracks,
    perTrack: settings.creditsPerTrack,
    monthly: settings.creditsMonthly,
    remaining,
    demo,
  });
  const gate = canLaunch(estimate);
  return { estimate, blocked: gate.blocked, reason: gate.reason };
}
