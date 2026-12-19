/**
 * Тесты каталога: целостность справочников и отсутствие лексики,
 * которую потом отбраковывает линтер промптов. Каталог — источник правды
 * и для генерации, и для подписей в интерфейсе, поэтому расхождения
 * здесь дороже всего.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  BASSES,
  DAYPARTS,
  DEFECT_REASONS,
  DRUMS,
  LEADS,
  MODES,
  ROOMS,
  STATUS_LABELS,
  STYLES,
  STYLE_BY_ID,
  SUBGENRE_BY_ID,
  TEXTURES,
  ZONES,
  ZONE_BY_ID,
  DAYPART_BY_ID,
  type DaypartId,
  type ModeId,
  type StyleId,
} from "../src/lib/catalog.js";

const styleIds = STYLES.map((s) => s.id);
const zoneIds: string[] = ZONES.map((z) => z.id);
const dayIds: DaypartId[] = DAYPARTS.map((d) => d.id);

/* ---------- базовые инварианты ---------- */

test("каталог: идентификаторы уникальны", () => {
  assert.equal(new Set(styleIds).size, styleIds.length, "дубли среди стилей");
  assert.equal(new Set(zoneIds).size, zoneIds.length, "дубли среди зон");
  assert.equal(new Set(dayIds).size, dayIds.length, "дубли среди времён суток");
  assert.equal(new Set(DEFECT_REASONS.map((r) => r.id)).size, DEFECT_REASONS.length, "дубли причин брака");
});

test("каталог: все стили описаны в справочниках и наоборот", () => {
  assert.deepEqual(Object.keys(STYLE_BY_ID).sort(), styleIds.slice().sort());
  assert.deepEqual(Object.keys(ZONE_BY_ID).sort(), zoneIds.slice().sort());
  assert.deepEqual(Object.keys(DAYPART_BY_ID).sort(), dayIds.slice().sort());
});

test("каталог: доли стилей в сумме дают единицу", () => {
  const sum = STYLES.reduce((a, s) => a + s.share, 0);
  assert.ok(Math.abs(sum - 1) < 0.02, `сумма долей ${sum.toFixed(3)} — план из 2000 треков разъедется`);
  for (const s of STYLES) assert.ok(s.share > 0, `${s.id}: доля должна быть больше нуля`);
});

test("каталог: у каждого стиля заполнены поджанры, лиды, ударные и бас", () => {
  for (const s of STYLES) {
    assert.ok(s.subgenres.length >= 3, `${s.id}: мало поджанров`);
    assert.ok(s.leads.length >= 3, `${s.id}: мало лидов`);
    // у стилей, которые чаще звучат без ритма (ambient), вариантов ударных меньше — это норма
    const minDrums = s.noDrumsChance >= 0.5 ? 2 : 3;
    assert.ok(s.drums.length >= minDrums, `${s.id}: мало вариантов ударных (${s.drums.length})`);
    assert.ok(s.basses.length >= 2, `${s.id}: мало вариантов баса`);
    assert.ok(s.vocalFlavor.length > 0 && s.blurb.length > 0, `${s.id}: пустое описание`);
  }
});

test("каталог: все ссылки стилей разрешаются в справочники", () => {
  for (const s of STYLES) {
    for (const d of s.drums) assert.ok(DRUMS[d], `${s.id}: неизвестные ударные «${d}»`);
    for (const l of s.leads) assert.ok(LEADS[l], `${s.id}: неизвестный лид «${l}»`);
    for (const b of s.basses) assert.ok(BASSES[b], `${s.id}: неизвестный бас «${b}»`);
    for (const g of s.subgenres) assert.ok(SUBGENRE_BY_ID[g.id], `${s.id}: поджанр «${g.id}» не в индексе`);
  }
});

test("каталог: внутри стиля нет повторов в списках признаков", () => {
  // повтор в списке работает как неявный двойной вес: значение выпадает чаще остальных
  for (const s of STYLES) {
    for (const [field, list] of [
      ["leads", s.leads],
      ["drums", s.drums],
      ["basses", s.basses],
      ["subgenres", s.subgenres.map((g) => g.id)],
    ] as [string, string[]][]) {
      const dupes = list.filter((v, i) => list.indexOf(v) !== i);
      assert.deepEqual(dupes, [], `${s.id}.${field}: повторы ${dupes.join(", ")}`);
    }
  }
});

test("каталог: поджанры не повторяются между стилями", () => {
  const all = STYLES.flatMap((s) => s.subgenres.map((g) => g.id));
  const dupes = all.filter((id, i) => all.indexOf(id) !== i);
  assert.deepEqual(dupes, [], `повторяющиеся поджанры: ${dupes.join(", ")}`);
});

test("каталог: BPM-диапазоны корректны и правдоподобны для отельного радио", () => {
  for (const s of STYLES) {
    const [lo, hi] = s.bpm;
    assert.ok(lo < hi, `${s.id}: нижняя граница не меньше верхней`);
    assert.ok(lo >= 40 && hi <= 140, `${s.id}: диапазон ${lo}–${hi} вне 40–140`);
  }
});

/* ---------- веса планирования ---------- */

test("каталог: веса зон покрывают все стили и времена суток", () => {
  for (const z of ZONES) {
    for (const id of styleIds) {
      const w = z.styleW[id as StyleId];
      assert.equal(typeof w, "number", `${z.id}: нет веса для стиля ${id}`);
      assert.ok(Number.isFinite(w) && w >= 0, `${z.id}/${id}: некорректный вес ${w}`);
    }
    for (const d of dayIds) {
      const w = z.dayW[d];
      assert.equal(typeof w, "number", `${z.id}: нет веса для времени ${d}`);
      assert.ok(Number.isFinite(w) && w >= 0, `${z.id}/${d}: некорректный вес ${w}`);
    }
    assert.ok(Object.values(z.styleW).some((w) => w > 0), `${z.id}: все стили с нулевым весом`);
    assert.ok(Object.values(z.dayW).some((w) => w > 0), `${z.id}: все времена с нулевым весом`);
  }
});

test("каталог: веса времени суток покрывают все лады", () => {
  for (const d of DAYPARTS) {
    for (const m of MODES) {
      const w = d.modeW[m as ModeId];
      assert.equal(typeof w, "number", `${d.id}: нет веса для лада ${m}`);
      assert.ok(w > 0, `${d.id}/${m}: нулевая вероятность лада`);
    }
  }
});

test("каталог: у зон есть сцены, у времён суток — описания света", () => {
  for (const z of ZONES) {
    assert.ok(z.scenes.length >= 2, `${z.id}: мало сцен для промпта`);
    for (const s of z.scenes) assert.ok(s.trim().length > 10, `${z.id}: пустая сцена`);
  }
  for (const d of DAYPARTS) {
    assert.ok(d.lights.length >= 2, `${d.id}: мало описаний света`);
    for (const l of d.lights) assert.ok(l.trim().length > 10, `${d.id}: пустое описание света`);
    assert.ok(d.hours.length > 0, `${d.id}: не указаны часы`);
  }
});

test("каталог: справочники текстур, комнат и статусов не пустые", () => {
  assert.ok(Object.keys(TEXTURES).length >= 3);
  assert.ok(ROOMS.length >= 3);
  for (const [k, v] of Object.entries(TEXTURES)) assert.ok(v.trim().length > 10, `текстура ${k} пустая`);
  assert.deepEqual(Object.keys(STATUS_LABELS).sort(), ["approved", "defect", "failed", "generating", "queued", "review"]);
});

/* ---------- лексика ---------- */

test("каталог: словари промптов не содержат запрещённых линтером слов", () => {
  const banned: [RegExp, string][] = [
    [/saturat/i, "saturation"],
    [/\bdusty\b/i, "dusty"],
    [/vinyl/i, "vinyl"],
    [/gritty|\bdirty\b/i, "gritty/dirty"],
    [/\b808\b/, "808"],
    [/punchy/i, "punchy"],
    [/\bheavy\b/i, "heavy"],
    [/sub-?bass|deep bass/i, "sub-bass/deep bass"],
  ];

  // тексты, которые реально попадают в промпт
  const phrases: [string, string][] = [];
  for (const [k, v] of Object.entries(LEADS)) phrases.push([`leads.${k}`, v.en]);
  for (const [k, v] of Object.entries(DRUMS)) phrases.push([`drums.${k}`, v.en]);
  for (const [k, v] of Object.entries(BASSES)) phrases.push([`basses.${k}`, v.en]);
  for (const r of ROOMS) phrases.push(["rooms", r]);
  for (const [k, v] of Object.entries(TEXTURES)) phrases.push([`textures.${k}`, v]);
  for (const s of STYLES) for (const g of s.subgenres) phrases.push([`subgenres.${g.id}`, g.en]);
  for (const z of ZONES) for (const sc of z.scenes) phrases.push([`zones.${z.id}`, sc]);
  for (const d of DAYPARTS) for (const l of d.lights) phrases.push([`dayparts.${d.id}`, l]);

  const hits: string[] = [];
  for (const [where, text] of phrases) {
    for (const [re, name] of banned) {
      if (re.test(text)) hits.push(`${where}: «${name}» в «${text}»`);
    }
  }
  assert.deepEqual(hits, [], `запрещённая лексика попадёт в промпт:\n${hits.join("\n")}`);
});

test("каталог: английские подписи не пустые и не на русском", () => {
  const cyrillic = /[а-яё]/i;
  for (const s of STYLES) {
    assert.ok(s.en.trim().length > 0, `${s.id}: пустой en`);
    assert.ok(!cyrillic.test(s.en), `${s.id}: в английском названии кириллица`);
    for (const g of s.subgenres) {
      assert.ok(g.en.trim().length > 0, `${g.id}: пустой en`);
      assert.ok(!cyrillic.test(g.en), `${g.id}: в английском поджанре кириллица`);
    }
  }
});
