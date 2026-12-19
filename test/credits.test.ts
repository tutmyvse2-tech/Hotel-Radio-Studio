/**
 * Оценка кредитов перед запуском: арифметика, вердикты и тексты для интерфейса.
 * Проверяется без сети и без fmusic — на вход идут только числа из настроек.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  affordableTracks,
  canLaunch,
  estimateCredits,
  estimateSummary,
  fmtCredits,
  fmtShare,
  verdictLabel,
} from "../src/lib/credits.js";

/* ---------- базовый сценарий: 10 треков ---------- */

test("10 треков по 5 кредитов при лимите 10 000 — это 0,5 % лимита", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000 });
  assert.equal(e.total, 50);
  assert.equal(e.percentOfMonthly, 0.005);
  assert.equal(e.batchesPerMonth, 200);
  assert.equal(e.verdict, "ok");
  assert.equal(e.leftAfter, 9950);
  assert.equal(e.shortfall, 0);
});

test("10 треков при известном остатке: считается от остатка, а не от лимита", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 4321 });
  assert.equal(e.ceiling, 4321);
  assert.equal(e.leftAfter, 4271);
  assert.equal(e.verdict, "ok");
  assert.match(estimateSummary(e), /после запуска останется 4\s?271/);
});

test("дробная цена трека не теряется", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 0.5, monthly: 10000 });
  assert.equal(e.total, 5);
  assert.equal(e.percentOfMonthly, 0.0005);
});

test("дробные значения округляются до сотых", () => {
  const e = estimateCredits({ tracks: 3, perTrack: 0.333, monthly: 100 });
  assert.equal(e.total, 1);
});

/* ---------- вердикты ---------- */

test("не хватает остатка: вердикт over, посчитан дефицит", () => {
  const e = estimateCredits({ tracks: 100, perTrack: 5, monthly: 10000, remaining: 300 });
  assert.equal(e.total, 500);
  assert.equal(e.verdict, "over");
  assert.equal(e.shortfall, 200);
  assert.match(estimateSummary(e), /Не хватит/);
  assert.match(estimateSummary(e), /не хватает 200/);
});

test("нет остатка, но партия больше месячного лимита — тоже over", () => {
  const e = estimateCredits({ tracks: 1000, perTrack: 5, monthly: 3000 });
  assert.equal(e.verdict, "over");
  assert.equal(e.shortfall, 2000);
  assert.match(estimateSummary(e), /разбить на несколько месяцев/);
});

test("ровно на партию хватает — это «впритык», а не «хватит»", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 50 });
  assert.equal(e.leftAfter, 0);
  assert.equal(e.verdict, "tight");
  assert.match(verdictLabel(e), /впритык/);
});

test("после запуска остаётся меньше 20 % — предупреждение", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 55 });
  assert.equal(e.verdict, "tight");
  assert.match(estimateSummary(e), /Следующая партия может не пройти/);
});

test("запас больше 20 % — спокойный вердикт", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 1000 });
  assert.equal(e.verdict, "ok");
});

test("порог «впритык» можно сдвинуть", () => {
  const input = { tracks: 10, perTrack: 5, monthly: 10000, remaining: 1000 };
  assert.equal(estimateCredits(input).verdict, "ok");
  assert.equal(estimateCredits({ ...input, tightShare: 0.96 }).verdict, "tight");
});

test("лимит не задан — честное «сравнивать не с чем»", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 0 });
  assert.equal(e.percentOfMonthly, null);
  assert.equal(e.batchesPerMonth, null);
  assert.equal(e.ceiling, null);
  assert.equal(e.verdict, "unknown");
  assert.match(estimateSummary(e), /лимит не задан/i);
});

test("лимит не задан, но остаток известен — сравнение по остатку работает", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 0, remaining: 20 });
  assert.equal(e.verdict, "over");
  assert.equal(e.percentOfMonthly, null);
});

/* ---------- демо-режим ---------- */

test("демо-режим: с аккаунта не списывается ничего, но цена показана", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, demo: true });
  assert.equal(e.total, 0);
  assert.equal(e.listCost, 50);
  assert.equal(e.verdict, "demo");
  assert.equal(e.percentOfMonthly, 0);
  assert.match(estimateSummary(e), /не тратятся/);
  assert.match(estimateSummary(e), /стоил бы 50/);
});

test("демо-режим не пугает нехваткой, даже если остаток нулевой", () => {
  const e = estimateCredits({ tracks: 100, perTrack: 5, monthly: 10000, remaining: 0, demo: true });
  assert.equal(e.verdict, "demo");
  assert.equal(e.shortfall, 0);
});

/* ---------- вырожденные входы ---------- */

test("ноль треков — «нет треков», а не деление на ноль", () => {
  const e = estimateCredits({ tracks: 0, perTrack: 5, monthly: 10000 });
  assert.equal(e.total, 0);
  assert.equal(e.verdict, "empty");
  assert.equal(e.batchesPerMonth, null);
});

test("мусор на входе не бросает исключение и не даёт NaN", () => {
  const e = estimateCredits({ tracks: Number.NaN, perTrack: Number.NaN, monthly: Number.NaN, remaining: Number.NaN });
  assert.equal(e.tracks, 0);
  assert.equal(e.total, 0);
  assert.equal(e.remaining, 0);
  assert.equal(e.verdict, "demo" === e.verdict ? "demo" : "empty");
  assert.ok(Number.isFinite(e.shortfall));
});

test("отрицательные значения приводятся к нулю", () => {
  const e = estimateCredits({ tracks: -10, perTrack: -5, monthly: -1000, remaining: -50 });
  assert.equal(e.tracks, 0);
  assert.equal(e.total, 0);
  assert.equal(e.monthly, 0);
  assert.equal(e.remaining, 0);
  assert.equal(e.shortfall, 0);
});

test("нулевая цена трека: партия бесплатна, деления на ноль нет", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 0, monthly: 10000 });
  assert.equal(e.total, 0);
  assert.equal(e.batchesPerMonth, null);
  assert.equal(e.verdict, "ok");
});

test("дробное количество треков вниз, до целого", () => {
  const e = estimateCredits({ tracks: 10.9, perTrack: 5, monthly: 10000 });
  assert.equal(e.tracks, 10);
  assert.equal(e.total, 50);
});

/* ---------- форматирование ---------- */

test("fmtCredits: целые, дробные и пустые значения", () => {
  assert.equal(fmtCredits(50), "50");
  assert.equal(fmtCredits(0.5), "0,5");
  assert.equal(fmtCredits(1234), "1\u00a0234");
  assert.equal(fmtCredits(1234.5), "1\u00a0234,5");
  assert.equal(fmtCredits(null), "—");
  assert.equal(fmtCredits(Number.NaN), "—");
});

test("fmtShare: доли, проценты и очень маленькие значения", () => {
  assert.equal(fmtShare(0.005), "0,5 %");
  assert.equal(fmtShare(0.25), "25 %");
  assert.equal(fmtShare(0.00004), "меньше 0,1 %");
  assert.equal(fmtShare(0), "0 %");
  assert.equal(fmtShare(null), "—");
});

test("у каждого вердикта есть подпись", () => {
  const base = { tracks: 10, perTrack: 5, monthly: 10000 };
  const cases = [
    estimateCredits({ ...base, demo: true }),
    estimateCredits(base),
    estimateCredits({ ...base, remaining: 50 }),
    estimateCredits({ ...base, remaining: 10 }),
    estimateCredits({ ...base, monthly: 0 }),
    estimateCredits({ ...base, tracks: 0 }),
  ];
  const labels = cases.map(verdictLabel);
  assert.deepEqual(labels.length, 6);
  for (const l of labels) assert.ok(l.length > 0 && !l.includes("undefined"));
  assert.ok(new Set(labels).size >= 5, "подписи должны различаться: " + labels.join(" / "));
});

test("текст оценки никогда не содержит NaN и undefined", () => {
  const variants = [
    { tracks: 10, perTrack: 5, monthly: 10000 },
    { tracks: 10, perTrack: 5, monthly: 0 },
    { tracks: 10, perTrack: 5, monthly: 10000, remaining: 0 },
    { tracks: 0, perTrack: 5, monthly: 10000 },
    { tracks: 10, perTrack: 5, monthly: 10000, demo: true },
    { tracks: 10, perTrack: 5, monthly: 10000, remaining: 4321 },
  ];
  for (const v of variants) {
    const text = estimateSummary(estimateCredits(v));
    assert.ok(text.length > 0);
    assert.ok(!/NaN|undefined|Infinity/.test(text), "плохой текст: " + text);
  }
});

/* ---------- запрет запуска ---------- */

test("не хватает кредитов — запуск заблокирован, в причине дефицит", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 45 });
  const gate = canLaunch(e);
  assert.equal(gate.blocked, true);
  assert.match(gate.reason, /Запуск заблокирован/);
  assert.match(gate.reason, /не хватает 5/);
  assert.match(gate.reason, /Уменьши партию|поправь «кредитов за трек»/);
});

test("партия дороже месячного лимита — тоже блокировка", () => {
  const gate = canLaunch(estimateCredits({ tracks: 1000, perTrack: 5, monthly: 3000 }));
  assert.equal(gate.blocked, true);
});

test("достаточно кредитов — запуск разрешён, причина пустая", () => {
  const gate = canLaunch(estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 4321 }));
  assert.equal(gate.blocked, false);
  assert.equal(gate.reason, "");
});

test("«впритык» не блокирует: кредитов хватает, это только предупреждение", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 50 });
  assert.equal(e.verdict, "tight");
  assert.equal(canLaunch(e).blocked, false);
});

test("демо-режим не блокируется даже при нулевом остатке", () => {
  const e = estimateCredits({ tracks: 100, perTrack: 5, monthly: 10000, remaining: 0, demo: true });
  assert.equal(canLaunch(e).blocked, false);
});

test("неизвестные данные не блокируют: запрет опирается только на факт", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 0 });
  assert.equal(e.verdict, "unknown");
  assert.equal(canLaunch(e).blocked, false);
});

test("нулевая партия не блокируется", () => {
  assert.equal(canLaunch(estimateCredits({ tracks: 0, perTrack: 5, monthly: 10000 })).blocked, false);
});

test("ровно на партию кредитов — не блокировка (впритык, но хватает)", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 50 });
  assert.equal(e.shortfall, 0);
  assert.equal(canLaunch(e).blocked, false);
});

/* ---------- сколько треков влезает ---------- */

test("affordableTracks: считается по остатку аккаунта", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 45 });
  assert.equal(affordableTracks(e), 9);
});

test("affordableTracks: округление вниз — на 45 кредитах при цене 6 влезает 7, а не 8", () => {
  const e = estimateCredits({ tracks: 10, perTrack: 6, monthly: 10000, remaining: 45 });
  assert.equal(e.total, 60);
  assert.equal(affordableTracks(e), 7);
  assert.equal(canLaunch(estimateCredits({ tracks: 7, perTrack: 6, monthly: 10000, remaining: 45 })).blocked, false);
});

test("affordableTracks: по месячному лимиту, если остаток неизвестен", () => {
  assert.equal(affordableTracks(estimateCredits({ tracks: 10, perTrack: 5, monthly: 1000 })), 200);
});

test("affordableTracks: дробная цена трека", () => {
  assert.equal(affordableTracks(estimateCredits({ tracks: 10, perTrack: 0.5, monthly: 10000, remaining: 45 })), 90);
});

test("affordableTracks: без потолка или при нулевой цене — null", () => {
  assert.equal(affordableTracks(estimateCredits({ tracks: 10, perTrack: 5, monthly: 0 })), null);
  assert.equal(affordableTracks(estimateCredits({ tracks: 10, perTrack: 0, monthly: 10000 })), null);
});

test("affordableTracks: нулевой остаток даёт 0 треков", () => {
  assert.equal(affordableTracks(estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 0 })), 0);
});

test("подсказка «сократить до N» реально снимает блокировку", () => {
  const blocked = estimateCredits({ tracks: 10, perTrack: 5, monthly: 10000, remaining: 45 });
  assert.equal(canLaunch(blocked).blocked, true);
  const n = affordableTracks(blocked) as number;
  const trimmed = estimateCredits({ tracks: n, perTrack: 5, monthly: 10000, remaining: 45 });
  assert.equal(canLaunch(trimmed).blocked, false);
  assert.equal(trimmed.total, 45, "сокращённая партия должна укладываться ровно в остаток");
});
