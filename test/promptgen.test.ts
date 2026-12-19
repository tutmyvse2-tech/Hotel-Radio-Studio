/**
 * Тесты генератора промптов: детерминизм, правила скила, эскалация чистоты
 * и планирование партии. Модули чистые (никаких БД и сети), поэтому тесты
 * быстрые и стабильные.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  buildPrompt,
  hardenSpec,
  lintPrompt,
  mulberry32,
  planTracks,
  type BatchParams,
  type PlanContext,
  type PromptSpec,
} from "../src/lib/promptgen.js";
import { DAYPARTS, DRUMS, STYLES, ZONES } from "../src/lib/catalog.js";

/* ---------- помощники ---------- */

const baseSpec = (over: Partial<PromptSpec> = {}): PromptSpec => ({
  style: "lounge",
  zone: "lobby",
  daypart: "evening",
  subgenre: "l-smooth",
  lead: "rhodes",
  drums: "brush-ride",
  bass: "upright",
  bpm: 92,
  keyName: "F dorian",
  vocal: false,
  room: 0,
  texture: null,
  zoneVariant: 0,
  dayVariant: 0,
  tpl: 0,
  level: 0,
  ...over,
});

/** Базовый контекст планирования: пустая база, все стили с равными долями. */
const emptyCtx = (over: Partial<PlanContext> = {}): PlanContext => ({
  styleShares: Object.fromEntries(STYLES.map((s) => [s.id, s.share])) as PlanContext["styleShares"],
  styleCounts: {},
  cellCounts: {},
  usedTitles: new Set<string>(),
  usedPrompts: new Set<string>(),
  ...over,
});

const errors = (issues: ReturnType<typeof lintPrompt>) => issues.filter((i) => i.level === "error");

/* ---------- ГПСЧ ---------- */

test("mulberry32: один сид — одна последовательность", () => {
  const a = mulberry32(20261219);
  const b = mulberry32(20261219);
  const seqA = Array.from({ length: 50 }, () => a());
  const seqB = Array.from({ length: 50 }, () => b());
  assert.deepEqual(seqA, seqB);
});

test("mulberry32: значения в [0, 1) и разные сиды дают разные числа", () => {
  const rng = mulberry32(1);
  const vals = Array.from({ length: 1000 }, () => rng());
  for (const v of vals) assert.ok(v >= 0 && v < 1, `вне диапазона: ${v}`);
  assert.notDeepEqual(vals.slice(0, 10), Array.from({ length: 10 }, mulberry32(2)));
});

/* ---------- сборка промпта ---------- */

test("buildPrompt: обязательные элементы промпта на месте", () => {
  const p = buildPrompt(baseSpec({ bpm: 96, keyName: "Bb minor" }));
  assert.match(p, /96 BPM/);
  assert.match(p, /key of Bb minor/);
  assert.match(p, /Clean high-fidelity studio recording/);
  assert.match(p, /plenty of headroom/);
  assert.match(p, /instrumental/);
  assert.match(p, /No distortion, no clipping/);
  assert.ok(!/vocal/.test(p), "инструментальный трек не должен упоминать вокал");
});

test("buildPrompt: вокальный вариант помечает вокал, а не инструментал", () => {
  const p = buildPrompt(baseSpec({ style: "lounge", vocal: true }));
  assert.match(p, /vocal/);
  assert.ok(!/^.*\binstrumental\b/.test(p), "вокальный трек не должен называться инструменталом");
});

test("buildPrompt: вариант без ударных не упоминает тарелки и кик", () => {
  const p = buildPrompt(baseSpec({ drums: "none" }));
  assert.match(p, /no drums/i);
  assert.ok(!/harsh cymbals|kick/i.test(p), `в промпте без ударных не должно быть ударных: ${p}`);
  assert.match(p, /No drums, no distortion, no clipping/);
});

test("buildPrompt: один и тот же spec даёт один и тот же текст", () => {
  const spec = baseSpec();
  assert.equal(buildPrompt(spec), buildPrompt(spec));
});

test("buildPrompt: любой собранный промпт проходит собственный линтер без ошибок", () => {
  for (const style of STYLES) {
    for (const drums of style.drums) {
      for (const level of [0, 1, 2]) {
        for (const vocal of [false, true]) {
          const spec = baseSpec({
            style: style.id,
            subgenre: style.subgenres[0].id,
            lead: style.leads[0],
            drums,
            bass: style.basses[0],
            vocal,
            level,
            bpm: style.bpm[0],
            keyName: "C major",
          });
          const prompt = buildPrompt(spec);
          const errs = errors(lintPrompt(prompt, style.id));
          assert.deepEqual(errs, [], `${style.id}/${drums}/level ${level}: ${errs.map((e) => e.text).join("; ")}`);
        }
      }
    }
  }
});

/* ---------- линтер ---------- */

test("lintPrompt: чистый промпт получает отметку ok", () => {
  const issues = lintPrompt(buildPrompt(baseSpec()), "lounge");
  assert.equal(issues.length, 1);
  assert.equal(issues[0].level, "ok");
});

test("lintPrompt: каждая запрещённая фраза ловится как ошибка", () => {
  const banned = ["warm saturation", "dusty drums", "vinyl crackle", "gritty guitars", "extra 808", "punchy kick", "heavy bass"];
  for (const phrase of banned) {
    const prompt = buildPrompt(baseSpec()) + " " + phrase;
    const errs = errors(lintPrompt(prompt, "lounge"));
    assert.ok(errs.length > 0, `не поймано: «${phrase}»`);
  }
});

test("lintPrompt: обязательная фраза «no heavy sub-bass» не считается нарушением", () => {
  const prompt = buildPrompt(baseSpec());
  assert.match(prompt, /no heavy sub-bass/i);
  assert.deepEqual(errors(lintPrompt(prompt, "lounge")), []);
});

test("lintPrompt: lo-fi вне стиля lofi — предупреждение, внутри стиля — норма", () => {
  const prompt = buildPrompt(baseSpec()) + " Lo-fi warmth.";
  const outside = lintPrompt(prompt, "chillout");
  assert.ok(outside.some((i) => i.level === "warn" && /lo-fi/i.test(i.text)));
  assert.ok(!errors(outside).length, "lo-fi не должен давать ошибку");
  const inside = lintPrompt(prompt, "lofi");
  assert.ok(!inside.some((i) => i.level === "warn" && /lo-fi/i.test(i.text)));
});

test("lintPrompt: перегруженный промпт получает предупреждение", () => {
  const prompt = buildPrompt(baseSpec()) + " " + "very soft pad. ".repeat(90);
  assert.ok(prompt.length > 1100);
  assert.ok(lintPrompt(prompt, "lounge").some((i) => i.level === "warn" && /перегружен/.test(i.text)));
});

/* ---------- эскалация чистоты ---------- */

test("hardenSpec: уровень растёт, исходный spec не меняется", () => {
  const spec = baseSpec({ drums: "brush-kit" });
  const next = hardenSpec(spec);
  assert.equal(next.level, 1);
  assert.equal(spec.level, 0);
  assert.notEqual(next, spec);
});

test("hardenSpec: сначала убирается кик, затем ударные целиком", () => {
  const withKick = Object.entries(DRUMS).find(([, d]) => d.kick)?.[0];
  assert.ok(withKick, "в каталоге должен быть барабан с киком");

  const once = hardenSpec(baseSpec({ drums: withKick! }));
  assert.ok(DRUMS[once.drums], "новый барабан должен существовать в каталоге");
  assert.ok(!DRUMS[once.drums].kick, `кик должен исчезнуть, получено: ${once.drums}`);

  const twice = hardenSpec(hardenSpec(baseSpec({ drums: withKick! })));
  assert.equal(DRUMS[twice.drums].none, true, "на втором уровне ударных быть не должно");
  assert.ok(["upright", "pad-low", "cello-low"].includes(twice.bass));
});

test("hardenSpec: на уровне 2 ударные убираются всегда", () => {
  for (const style of STYLES) {
    for (const drums of style.drums) {
      const hard = hardenSpec(hardenSpec(baseSpec({ drums })));
      assert.equal(DRUMS[hard.drums].none, true, `${style.id}/${drums} → ${hard.drums}`);
    }
  }
});

/* ---------- планирование партии ---------- */

const params = (over: Partial<BatchParams> = {}): BatchParams => ({ count: 20, seed: 424242, ...over });

test("planTracks: количество, уникальность названий и промптов", () => {
  const tracks = planTracks(params({ count: 30 }), emptyCtx());
  assert.equal(tracks.length, 30);
  assert.equal(new Set(tracks.map((t) => t.title)).size, 30, "названия должны быть уникальны");
  assert.equal(new Set(tracks.map((t) => t.prompt)).size, 30, "промпты должны быть уникальны");
});

test("planTracks: один сид — одна и та же партия", () => {
  const a = planTracks(params(), emptyCtx());
  const b = planTracks(params(), emptyCtx());
  assert.deepEqual(a, b);
});

test("planTracks: разные сиды дают разные партии", () => {
  const a = planTracks(params({ seed: 1 }), emptyCtx());
  const b = planTracks(params({ seed: 2 }), emptyCtx());
  assert.notDeepEqual(a.map((t) => t.prompt), b.map((t) => t.prompt));
});

test("planTracks: все промпты партии проходят линтер без ошибок", () => {
  const tracks = planTracks(params({ count: 60 }), emptyCtx());
  for (const t of tracks) {
    const errs = errors(lintPrompt(t.prompt, t.spec.style));
    assert.deepEqual(errs, [], `${t.title}: ${errs.map((e) => e.text).join("; ")}`);
  }
});

test("planTracks: фильтры стилей, зон и времени соблюдаются", () => {
  const tracks = planTracks(
    params({ count: 25, styles: ["ambient", "downtempo"], zones: ["spa", "lobby"], dayparts: ["night"] }),
    emptyCtx(),
  );
  assert.equal(tracks.length, 25);
  for (const t of tracks) {
    assert.ok(["ambient", "downtempo"].includes(t.spec.style), `стиль ${t.spec.style}`);
    assert.ok(["spa", "lobby"].includes(t.spec.zone), `зона ${t.spec.zone}`);
    assert.equal(t.spec.daypart, "night");
  }
});

test("planTracks: энергия в 1..5, BPM в диапазоне стиля", () => {
  const tracks = planTracks(params({ count: 40 }), emptyCtx());
  for (const t of tracks) {
    assert.ok(t.energy >= 1 && t.energy <= 5, `энергия ${t.energy}`);
    const style = STYLES.find((s) => s.id === t.spec.style)!;
    assert.ok(
      t.spec.bpm >= style.bpm[0] - 1 && t.spec.bpm <= style.bpm[1] + 1,
      `${t.spec.style}: BPM ${t.spec.bpm} вне ${style.bpm.join("–")}`,
    );
  }
});

test("planTracks: vocalShare=0 — только инструментал", () => {
  const tracks = planTracks(params({ count: 30, vocalShare: 0 }), emptyCtx());
  assert.ok(tracks.every((t) => t.spec.vocal === false));
});

test("planTracks: в спа вокала не бывает", () => {
  const tracks = planTracks(params({ count: 30, zones: ["spa"], vocalShare: 0.5 }), emptyCtx());
  assert.ok(tracks.every((t) => t.spec.vocal === false), "зона спа должна быть без вокала");
});

test("planTracks: при большой доле вокал появляется", () => {
  const tracks = planTracks(params({ count: 40, styles: ["lounge"], vocalShare: 0.5 }), emptyCtx());
  assert.ok(tracks.some((t) => t.spec.vocal), "при vocalShare=0.5 вокал должен встречаться");
});

test("planTracks: партия покрывает разные ячейки «зона × время»", () => {
  const tracks = planTracks(params({ count: 60 }), emptyCtx());
  const cells = new Set(tracks.map((t) => `${t.spec.zone}|${t.spec.daypart}`));
  assert.ok(cells.size >= 15, `покрыто всего ${cells.size} ячеек из 25`);
  assert.ok(cells.size <= ZONES.length * DAYPARTS.length);
});

test("planTracks: план стилей соблюдается — при доле lofi=1 партия почти вся lofi", () => {
  const shares = Object.fromEntries(STYLES.map((s) => [s.id, s.id === "lofi" ? 1 : 0])) as PlanContext["styleShares"];
  const tracks = planTracks(params({ count: 20 }), emptyCtx({ styleShares: shares }));
  const lofi = tracks.filter((t) => t.spec.style === "lofi").length;
  assert.ok(lofi >= 16, `lofi: ${lofi} из 20 — пропорции плана не соблюдаются`);
});

test("planTracks: количество зажимается в 1..200", () => {
  assert.equal(planTracks(params({ count: 0 }), emptyCtx()).length, 1);
  assert.equal(planTracks(params({ count: 500 }), emptyCtx()).length, 200);
});

test("planTracks: продолжение партии учитывает уже занятые названия", () => {
  const first = planTracks(params({ count: 10 }), emptyCtx());
  const usedTitles = new Set(first.map((t) => t.title));
  const usedPrompts = new Set(first.map((t) => t.prompt));
  const second = planTracks(params({ count: 10, seed: 777 }), emptyCtx({ usedTitles, usedPrompts }));
  const overlap = second.filter((t) => usedTitles.has(t.title));
  assert.equal(overlap.length, 0, "названия не должны повторяться между партиями");
});
