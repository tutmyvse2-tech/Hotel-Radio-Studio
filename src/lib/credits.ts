/**
 * Оценка кредитов до запуска партии: «10 треков ≈ 50 кредитов = 0,5 % месячного лимита».
 *
 * Чистая арифметика без обращений к fmusic и без базы: одинаково считается на клиенте
 * (в форме новой партии) и на сервере, и проверяется тестами без сети.
 */

export type CreditsVerdict = "demo" | "ok" | "tight" | "over" | "unknown" | "empty";

export interface CreditsInput {
  /** сколько треков в партии */
  tracks: number;
  /** цена одного трека в кредитах (app_settings.creditsPerTrack) */
  perTrack: number;
  /** месячный лимит тарифа (app_settings.creditsMonthly), 0 = не задан */
  monthly: number;
  /** остаток на аккаунте из fmusic, если удалось узнать */
  remaining?: number | null;
  /** генерация идёт демо-движком — кредиты не тратятся */
  demo?: boolean;
  /** доля доступного, ниже которой считаем «впритык» (по умолчанию 20 %) */
  tightShare?: number;
}

export interface CreditsEstimate {
  tracks: number;
  perTrack: number;
  /** сколько спишется с аккаунта: в демо-режиме 0 */
  total: number;
  /** сколько стоил бы запуск платно — полезно показать и в демо */
  listCost: number;
  monthly: number;
  /** с чем сравниваем: остаток аккаунта, а если он неизвестен — месячный лимит */
  ceiling: number | null;
  /** доля месячного лимита (0,05 = 5 %), null если лимит не задан */
  percentOfMonthly: number | null;
  /** сколько таких партий влезает в лимит */
  batchesPerMonth: number | null;
  remaining: number | null;
  /** сколько останется после запуска */
  leftAfter: number | null;
  /** сколько кредитов не хватает до потолка */
  shortfall: number;
  /** доля потолка, ниже которой считаем «впритык» */
  tightShare: number;
  demo: boolean;
  verdict: CreditsVerdict;
}

const num = (v: number | null | undefined): number => (Number.isFinite(v ?? NaN) ? Math.max(0, Number(v)) : 0);

const round2 = (v: number): number => Math.round(v * 100) / 100;

/** Оценка кредитов на партию. Ничего не бросает: мусор на входе считается нулём. */
export function estimateCredits(input: CreditsInput): CreditsEstimate {
  const tracks = Math.floor(num(input.tracks));
  const perTrack = num(input.perTrack);
  const monthly = num(input.monthly);
  const demo = input.demo === true;
  // потолок 1: порог «впритык» больше 100 % доступного смысла не имеет
  const tightShare = Math.min(1, Math.max(0, input.tightShare ?? 0.2));

  const listCost = round2(tracks * perTrack);
  const total = demo ? 0 : listCost;

  const remaining = input.remaining == null ? null : num(input.remaining);
  const ceiling = remaining ?? (monthly > 0 ? monthly : null);

  const percentOfMonthly = monthly > 0 ? total / monthly : null;
  const batchesPerMonth = monthly > 0 && total > 0 ? Math.floor(monthly / total) : null;
  const leftAfter = ceiling == null ? null : round2(ceiling - total);
  const shortfall = ceiling != null && total > ceiling ? round2(total - ceiling) : 0;

  let verdict: CreditsVerdict;
  if (demo) verdict = "demo";
  else if (tracks === 0) verdict = "empty";
  else if (ceiling == null) verdict = "unknown";
  else if (total > ceiling) verdict = "over";
  else if (leftAfter !== null && leftAfter <= ceiling * tightShare) verdict = "tight";
  else verdict = "ok";

  return {
    tracks,
    perTrack,
    total,
    listCost,
    monthly,
    ceiling,
    percentOfMonthly,
    batchesPerMonth,
    remaining,
    leftAfter,
    shortfall,
    tightShare,
    demo,
    verdict,
  };
}

/** 1234.5 → «1 234,5», 50 → «50», null → «—» */
export function fmtCredits(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const v = Math.round(Number(n) * 10) / 10;
  return Number.isInteger(v)
    ? v.toLocaleString("ru-RU")
    : v.toLocaleString("ru-RU", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** 0.005 → «0,5 %», 0.00004 → «меньше 0,1 %», 0.25 → «25 %» */
export function fmtShare(p: number | null | undefined): string {
  if (p == null || !Number.isFinite(p)) return "—";
  if (p <= 0) return "0 %";
  if (p < 0.001) return "меньше 0,1 %";
  const pct = p * 100;
  const v = pct < 10 ? Math.round(pct * 10) / 10 : Math.round(pct);
  return `${v.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} %`;
}

/** Короткая подпись вердикта для чипа в интерфейсе. */
export function verdictLabel(e: CreditsEstimate): string {
  switch (e.verdict) {
    case "demo":
      return "демо · без списания";
    case "ok":
      return "кредитов хватит";
    case "tight":
      return "впритык";
    case "over":
      return "не хватит";
    case "unknown":
      return "лимит не задан";
    case "empty":
      return "нет треков";
  }
}

/** Можно ли запускать партию: старт блокируется, когда кредитов заведомо не хватает. */
export interface LaunchGate {
  blocked: boolean;
  /** почему заблокировано или что мешает — текст для интерфейса и ответа API */
  reason: string;
}

/**
 * Запуск запрещён только при вердикте «не хватит» — то есть когда стоимость партии
 * больше известного остатка (или месячного лимита, если остаток не узнать).
 * Неизвестные данные блокировкой не считаются: запрет должен опираться на факт.
 */
export function canLaunch(e: CreditsEstimate): LaunchGate {
  if (e.verdict !== "over") return { blocked: false, reason: "" };
  return {
    blocked: true,
    reason: `Запуск заблокирован: ${estimateSummary(e)} Уменьши партию, дождись пополнения кредитов или поправь «кредитов за трек» в настройках.`,
  };
}

/**
 * Сколько треков влезает в доступное: подсказка «сократить до N».
 * null — ограничения нет или посчитать нельзя (цена нулевая, потолок неизвестен).
 */
export function affordableTracks(e: CreditsEstimate): number | null {
  if (e.perTrack <= 0 || e.ceiling == null) return null;
  return Math.max(0, Math.floor(e.ceiling / e.perTrack));
}

/** Готовое объяснение для формы запуска. */
export function estimateSummary(e: CreditsEstimate): string {
  switch (e.verdict) {
    case "demo":
      return `Демо-режим: кредиты не тратятся. Платный запуск стоил бы ${fmtCredits(e.listCost)}.`;
    case "empty":
      return "Треков нет — считать нечего.";
    case "unknown":
      return `${fmtCredits(e.total)} кредитов. Месячный лимит не задан — сравнивать не с чем.`;
    case "over": {
      const base = `Не хватит: нужно ${fmtCredits(e.total)}, доступно ${fmtCredits(e.ceiling)}, не хватает ${fmtCredits(e.shortfall)}.`;
      return e.percentOfMonthly != null && e.percentOfMonthly > 1
        ? `${base} Это ${fmtShare(e.percentOfMonthly)} месячного лимита — придётся разбить на несколько месяцев.`
        : base;
    }
    case "tight": {
      const leftShare = e.ceiling ? (e.leftAfter ?? 0) / e.ceiling : null;
      return `Хватит, но впритык: останется ${fmtCredits(e.leftAfter)} из ${fmtCredits(e.ceiling)} (${fmtShare(leftShare)} доступного). Следующая партия может не пройти.`;
    }
    case "ok": {
      const parts = [`${fmtCredits(e.total)} кредитов`];
      if (e.percentOfMonthly != null) parts.push(`— ${fmtShare(e.percentOfMonthly)} месячного лимита`);
      const head = parts.join(" ");
      const tail: string[] = [];
      if (e.batchesPerMonth != null) tail.push(`таких партий в лимит войдёт ≈ ${e.batchesPerMonth.toLocaleString("ru-RU")}`);
      if (e.remaining != null && e.leftAfter != null) tail.push(`после запуска останется ${fmtCredits(e.leftAfter)}`);
      return tail.length ? `${head}; ${tail.join(", ")}.` : `${head}.`;
    }
  }
}
