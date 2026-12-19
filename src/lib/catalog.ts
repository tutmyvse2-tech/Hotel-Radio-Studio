/**
 * Каталог признаков для отельного радио.
 * Используется и сервером (генерация промптов, имена файлов), и клиентом (подписи, цвета, фильтры).
 * Правила чистого звука взяты из скила flow-music-hotel-prompts.
 */

export type StyleId = "lounge" | "relax" | "chillout" | "downtempo" | "ambient" | "indie" | "lofi";
export type ZoneId = "reception" | "lobby" | "restaurant" | "spa" | "bar";
export type DaypartId = "morning" | "day" | "sunset" | "evening" | "night";
export type ModeId = "major" | "minor" | "dorian" | "lydian" | "mixolydian";

export interface Named {
  id: string;
  en: string;
  ru: string;
}

export interface StyleDef {
  id: StyleId;
  ru: string;
  en: string;
  color: string;
  /** Доля стиля в плане из 2000 треков (сумма ≈ 1). */
  share: number;
  bpm: [number, number];
  /** Множитель шанса вокала (0 — только инструментал). */
  vocalMul: number;
  noDrumsChance: number;
  vocalFlavor: string;
  blurb: string;
  subgenres: Named[];
  leads: string[];
  drums: string[];
  basses: string[];
}

export interface ZoneDef {
  id: ZoneId;
  ru: string;
  en: string;
  emoji: string;
  color: string;
  energy: number;
  styleW: Record<StyleId, number>;
  dayW: Record<DaypartId, number>;
  scenes: string[];
}

export interface DaypartDef {
  id: DaypartId;
  ru: string;
  emoji: string;
  hours: string;
  energy: number;
  modeW: Record<ModeId, number>;
  lights: string[];
}

export const STYLES: StyleDef[] = [
  {
    id: "lounge",
    ru: "Лаунж",
    en: "Lounge",
    color: "#e6a94f",
    share: 0.2,
    bpm: [84, 110],
    vocalMul: 1.3,
    noDrumsChance: 0.03,
    vocalFlavor: "lounge",
    blurb: "Джаз, босса-нова, коктейльная атмосфера",
    subgenres: [
      { id: "l-smooth", en: "Smooth jazzy lounge", ru: "Джазовый лаунж" },
      { id: "l-bossa", en: "Bossa nova lounge", ru: "Босса-нова лаунж" },
      { id: "l-nujazz", en: "Nu-jazz lounge", ru: "Ню-джаз лаунж" },
      { id: "l-cocktail", en: "Sophisticated cocktail lounge", ru: "Коктейльный лаунж" },
      { id: "l-med", en: "Mediterranean lounge", ru: "Средиземноморский лаунж" },
      { id: "l-latin", en: "Latin-tinged lounge", ru: "Латино-лаунж" },
      { id: "l-retro", en: "Retro space-age lounge", ru: "Ретро-лаунж" },
      { id: "l-house", en: "Soft deep-house lounge", ru: "Мягкий хаус-лаунж" },
    ],
    leads: ["rhodes", "wurli", "felt-piano", "jazz-gtr", "vibes", "flugel", "sax", "tenor-sax", "nylon", "clarinet", "flute", "oud", "strings"],
    drums: ["felt-brush", "brush-ride", "bossa", "conga", "snaps", "tambourine", "house-soft", "rim-hat"],
    basses: ["upright", "round-electric", "fretless", "finger-bass"],
  },
  {
    id: "relax",
    ru: "Релакс",
    en: "Relax",
    color: "#6fc7a5",
    share: 0.15,
    bpm: [58, 84],
    vocalMul: 0,
    noDrumsChance: 0.4,
    vocalFlavor: "relaxing",
    blurb: "Мягкие акустические пьесы для расслабления",
    subgenres: [
      { id: "r-acoustic", en: "Gentle acoustic relaxation", ru: "Акустический релакс" },
      { id: "r-piano", en: "Soft solo-piano relaxation", ru: "Фортепианный релакс" },
      { id: "r-spa", en: "Calm spa relaxation", ru: "Спа-релакс" },
      { id: "r-guitar", en: "Warm guitar relaxation", ru: "Гитарный релакс" },
      { id: "r-nature", en: "Peaceful nature-inspired relaxation", ru: "Релакс «природа»" },
      { id: "r-sleep", en: "Slow sleepy relaxation", ru: "Релакс для сна" },
      { id: "r-meditation", en: "Meditative relaxation", ru: "Медитативный релакс" },
    ],
    leads: ["felt-piano", "upright-piano", "nylon", "steel-gtr", "harp", "flute", "cello", "kalimba", "music-box", "strings", "vibes", "handpan", "celesta", "clarinet"],
    drums: ["shaker-only", "rim-hat", "brush-ride", "felt-brush"],
    basses: ["upright", "cello-low", "acoustic-bass", "pad-low"],
  },
  {
    id: "chillout",
    ru: "Чилаут",
    en: "Chillout",
    color: "#58b8d9",
    share: 0.18,
    bpm: [88, 112],
    vocalMul: 1.1,
    noDrumsChance: 0.04,
    vocalFlavor: "chillout",
    blurb: "Закатный, балеарский, мечтательный электронный чилл",
    subgenres: [
      { id: "c-balearic", en: "Balearic sunset chillout", ru: "Балеарский чилаут" },
      { id: "c-dream", en: "Dreamy electronic chillout", ru: "Мечтательный чилаут" },
      { id: "c-organic", en: "Organic acoustic-electronic chillout", ru: "Органический чилаут" },
      { id: "c-cinema", en: "Cinematic chillout", ru: "Кинематографичный чилаут" },
      { id: "c-tropical", en: "Tropical beach chillout", ru: "Тропический чилаут" },
      { id: "c-world", en: "World-flavoured chillout", ru: "Этно-чилаут" },
      { id: "c-melodic", en: "Smooth melodic chillout", ru: "Мелодичный чилаут" },
    ],
    leads: ["pad", "pluck", "rhodes", "clean-gtr", "nylon", "handpan", "bells", "strings", "flute", "vibes", "mellotron", "oud", "choir", "kalimba"],
    drums: ["house-soft", "felt-brush", "conga", "tambourine", "triphop", "rim-hat"],
    basses: ["round-electric", "fretless", "finger-bass", "upright"],
  },
  {
    id: "downtempo",
    ru: "Даунтемпо",
    en: "Downtempo",
    color: "#a98be0",
    share: 0.12,
    bpm: [74, 98],
    vocalMul: 1,
    noDrumsChance: 0.03,
    vocalFlavor: "downtempo",
    blurb: "Трип-хоп, ню-соул, органическая электроника",
    subgenres: [
      { id: "d-triphop", en: "Trip-hop-tinged downtempo", ru: "Трип-хоп даунтемпо" },
      { id: "d-organic", en: "Organic downtempo", ru: "Органический даунтемпо" },
      { id: "d-jazzy", en: "Jazzy downtempo", ru: "Джазовый даунтемпо" },
      { id: "d-electronica", en: "Warm electronica downtempo", ru: "Электроника-даунтемпо" },
      { id: "d-nusoul", en: "Nu-soul downtempo", ru: "Ню-соул даунтемпо" },
      { id: "d-cinema", en: "Cinematic downtempo", ru: "Кинематографичный даунтемпо" },
      { id: "d-dub", en: "Gentle dub-tinged downtempo", ru: "Даб-даунтемпо" },
    ],
    leads: ["rhodes", "wurli", "clean-gtr", "vibes", "pluck", "pad", "cello", "flugel", "kalimba", "bells", "jazz-gtr", "strings", "handpan"],
    drums: ["triphop", "felt-brush", "snaps", "conga", "swing-lofi", "brush-ride", "rim-hat"],
    basses: ["round-electric", "fretless", "upright", "finger-bass"],
  },
  {
    id: "ambient",
    ru: "Эмбиент",
    en: "Ambient",
    color: "#7f9cf5",
    share: 0.13,
    bpm: [52, 72],
    vocalMul: 0,
    noDrumsChance: 0.85,
    vocalFlavor: "ambient",
    blurb: "Паутина пэдов, тишина между нотами",
    subgenres: [
      { id: "a-warm", en: "Warm ambient", ru: "Тёплый эмбиент" },
      { id: "a-ethereal", en: "Ethereal pad ambient", ru: "Воздушный эмбиент" },
      { id: "a-piano", en: "Ambient piano", ru: "Эмбиент-фортепиано" },
      { id: "a-cinema", en: "Cinematic ambient", ru: "Кинематографичный эмбиент" },
      { id: "a-texture", en: "Textural ambient", ru: "Текстурный эмбиент" },
      { id: "a-guitar", en: "Ambient guitar", ru: "Эмбиент-гитара" },
      { id: "a-minimal", en: "Minimal ambient", ru: "Минимал-эмбиент" },
      { id: "a-nature", en: "Soft nature-inspired ambient", ru: "Эмбиент «природа»" },
    ],
    leads: ["pad", "choir", "felt-piano", "bells", "harp", "cello", "strings", "celesta", "music-box", "mellotron", "handpan", "glock", "flute", "clean-gtr"],
    drums: ["shaker-only", "rim-hat"],
    basses: ["pad-low", "cello-low"],
  },
  {
    id: "indie",
    ru: "Инди",
    en: "Indie",
    color: "#e0788f",
    share: 0.07,
    bpm: [84, 112],
    vocalMul: 1.6,
    noDrumsChance: 0.04,
    vocalFlavor: "indie",
    blurb: "Фолк, дрим-поп, камерная акустика",
    subgenres: [
      { id: "i-folk", en: "Dreamy indie folk", ru: "Инди-фолк" },
      { id: "i-pop", en: "Soft indie pop", ru: "Мягкий инди-поп" },
      { id: "i-acoustic", en: "Intimate indie acoustic", ru: "Инди-акустика" },
      { id: "i-chamber", en: "Chamber indie", ru: "Камерное инди" },
      { id: "i-bedroom", en: "Bedroom indie", ru: "Спальное инди" },
      { id: "i-electro", en: "Indie electronica", ru: "Инди-электроника" },
      { id: "i-dream", en: "Indie dream-pop", ru: "Инди дрим-поп" },
    ],
    leads: ["steel-gtr", "clean-gtr", "pedal-steel", "upright-piano", "felt-piano", "ukulele", "glock", "vibes", "mellotron", "violin", "cello", "celesta", "wurli", "nylon"],
    drums: ["felt-brush", "brush-ride", "tambourine", "snaps", "triphop", "swing-lofi", "rim-hat"],
    basses: ["round-electric", "finger-bass", "acoustic-bass", "upright"],
  },
  {
    id: "lofi",
    ru: "Lo-fi",
    en: "Lo-fi",
    color: "#f0a07c",
    share: 0.15,
    bpm: [66, 90],
    vocalMul: 0.5,
    noDrumsChance: 0.05,
    vocalFlavor: "lounge",
    blurb: "Чиллхоп и уютные биты (без грязи на барабанах)",
    subgenres: [
      { id: "f-chillhop", en: "Mellow chillhop", ru: "Мягкий чиллхоп" },
      { id: "f-jazzhop", en: "Jazzy lo-fi chillhop", ru: "Джазовый лоу-фай" },
      { id: "f-study", en: "Calm study beats", ru: "Study beats" },
      { id: "f-piano", en: "Lo-fi piano chill", ru: "Лоу-фай пиано" },
      { id: "f-guitar", en: "Warm lo-fi guitar chill", ru: "Лоу-фай гитара" },
      { id: "f-night", en: "Cosy late-night lo-fi", ru: "Ночной лоу-фай" },
      { id: "f-sleepy", en: "Sleepy lo-fi chill", ru: "Сонный лоу-фай" },
    ],
    leads: ["rhodes", "wurli", "felt-piano", "jazz-gtr", "nylon", "vibes", "kalimba", "music-box", "clean-gtr", "flute", "celesta", "bells"],
    drums: ["swing-lofi", "brush-ride", "felt-brush", "snaps", "rim-hat", "triphop"],
    basses: ["round-electric", "upright", "finger-bass", "fretless"],
  },
];

export const ZONES: ZoneDef[] = [
  {
    id: "reception",
    ru: "Рецепшен",
    en: "Reception",
    emoji: "🛎️",
    color: "#e6c27a",
    energy: 0.55,
    styleW: { lounge: 3, relax: 2, chillout: 2, downtempo: 1, ambient: 1, indie: 2, lofi: 1 },
    dayW: { morning: 3, day: 3, sunset: 1.5, evening: 2, night: 1 },
    scenes: [
      "Welcoming and unobtrusive, a polished background for a hotel reception desk",
      "Calm and courteous, setting a gracious first impression for guests arriving at the front desk",
      "Light and reassuring, music that sits quietly behind check-in conversations",
    ],
  },
  {
    id: "lobby",
    ru: "Лобби",
    en: "Lobby",
    emoji: "🏛️",
    color: "#d9a066",
    energy: 0.6,
    styleW: { lounge: 3, relax: 1, chillout: 3, downtempo: 2, ambient: 1, indie: 2, lofi: 1 },
    dayW: { morning: 2, day: 3, sunset: 2, evening: 2, night: 1 },
    scenes: [
      "Elegant and spacious, made for a marble hotel lobby with soft lamps and travellers passing through",
      "Refined and airy, like an open atrium with warm light and unhurried footsteps",
      "Easy and cosmopolitan, a soundtrack for a boutique hotel lobby lounge",
    ],
  },
  {
    id: "restaurant",
    ru: "Ресторан",
    en: "Restaurant",
    emoji: "🍽️",
    color: "#e08f6a",
    energy: 0.5,
    styleW: { lounge: 3, relax: 1, chillout: 2, downtempo: 2, ambient: 0.5, indie: 2, lofi: 1 },
    dayW: { morning: 2, day: 2, sunset: 2, evening: 3, night: 1 },
    scenes: [
      "Warm and conversational, designed to sit gently under table conversation in a hotel restaurant",
      "Gracious and inviting, for a candle-lit dining room where nothing competes with the talk",
      "Relaxed and appetising, a soft backdrop for dining in a hotel restaurant",
    ],
  },
  {
    id: "spa",
    ru: "Спа / терраса",
    en: "Spa & terrace",
    emoji: "🌿",
    color: "#74c7b0",
    energy: 0.1,
    styleW: { lounge: 1, relax: 3, chillout: 2, downtempo: 1, ambient: 4, indie: 0.5, lofi: 1 },
    dayW: { morning: 3, day: 3, sunset: 2, evening: 1.5, night: 1 },
    scenes: [
      "Slow, breathing and weightless, for a spa terrace beside still water",
      "Deeply calming and spacious, for a quiet spa where guests unwind",
      "Soothing and open, for a sun-warmed terrace with a pool and a wide sky",
    ],
  },
  {
    id: "bar",
    ru: "Ночной бар",
    en: "Night bar",
    emoji: "🍸",
    color: "#b087e0",
    energy: 0.45,
    styleW: { lounge: 3, relax: 0.5, chillout: 2, downtempo: 3, ambient: 0.5, indie: 1.5, lofi: 1 },
    dayW: { morning: 0.1, day: 0.5, sunset: 2, evening: 3, night: 3 },
    scenes: [
      "Intimate and sophisticated, for a dim hotel bar with low amber light",
      "Smooth and a little mysterious, for a cocktail bar at the top of the hotel",
      "Velvety and understated, a soft backdrop for quiet conversation over drinks",
    ],
  },
];

export const DAYPARTS: DaypartDef[] = [
  {
    id: "morning",
    ru: "Утро",
    emoji: "🌅",
    hours: "06–11",
    energy: 0.55,
    modeW: { major: 3, lydian: 2, mixolydian: 1, dorian: 1, minor: 0.5 },
    lights: [
      "fresh morning light and a gentle, optimistic wake-up",
      "soft sunrise glow and a bright, unhurried start to the day",
      "a quiet early morning with clear light and calm energy",
    ],
  },
  {
    id: "day",
    ru: "День",
    emoji: "☀️",
    hours: "11–17",
    energy: 0.75,
    modeW: { major: 3, mixolydian: 2, dorian: 1.5, lydian: 1, minor: 1 },
    lights: [
      "relaxed bright daytime, sunlit and easy",
      "a calm, clear afternoon with warm natural light",
      "an easygoing midday feel, light and spacious",
    ],
  },
  {
    id: "sunset",
    ru: "Закат",
    emoji: "🌇",
    hours: "17–20",
    energy: 0.5,
    modeW: { major: 2, dorian: 2, mixolydian: 1.5, minor: 1.5, lydian: 1 },
    lights: [
      "golden hour at sunset, warm and gently nostalgic",
      "the glowing hush of sunset, amber and unhurried",
      "a soft sunset mood with long shadows and warm colours",
    ],
  },
  {
    id: "evening",
    ru: "Вечер",
    emoji: "🌆",
    hours: "20–23",
    energy: 0.4,
    modeW: { dorian: 2.5, minor: 2, major: 1.5, mixolydian: 1, lydian: 0.7 },
    lights: [
      "the cosy glow of the evening, elegant and unhurried",
      "a mellow early-evening mood, refined and warm",
      "evening lamplight, relaxed and quietly refined",
    ],
  },
  {
    id: "night",
    ru: "Ночь",
    emoji: "🌙",
    hours: "23–06",
    energy: 0.15,
    modeW: { minor: 3, dorian: 2.5, lydian: 1, major: 0.7, mixolydian: 0.3 },
    lights: [
      "deep late-night calm, hushed and tender",
      "a dimly lit midnight mood, slow and intimate",
      "the quiet small hours, soft, dark and soothing",
    ],
  },
];

/** Ведущие тембры. `en` вставляется в промпт как подлежащее. */
export const LEADS: Record<string, { en: string; ru: string }> = {
  rhodes: { en: "warm Rhodes electric piano", ru: "Электропиано Rhodes" },
  wurli: { en: "mellow Wurlitzer electric piano", ru: "Электропиано Wurlitzer" },
  "felt-piano": { en: "soft felt-damped grand piano", ru: "Рояль (войлочное демпфирование)" },
  "upright-piano": { en: "intimate upright piano", ru: "Пианино" },
  nylon: { en: "fingerpicked nylon-string guitar", ru: "Нейлоновая гитара" },
  "jazz-gtr": { en: "clean hollow-body jazz guitar", ru: "Джазовая гитара" },
  "steel-gtr": { en: "gentle fingerpicked steel-string acoustic guitar", ru: "Акустическая гитара" },
  "clean-gtr": { en: "clean electric guitar with soft chorus", ru: "Чистая электрогитара" },
  vibes: { en: "soft vibraphone", ru: "Вибрафон" },
  marimba: { en: "airy marimba", ru: "Маримба" },
  kalimba: { en: "delicate kalimba", ru: "Калимба" },
  harp: { en: "soft harp", ru: "Арфа" },
  flute: { en: "breathy alto flute", ru: "Альтовая флейта" },
  flugel: { en: "muted flugelhorn", ru: "Флюгельгорн" },
  sax: { en: "velvety soprano saxophone played softly", ru: "Сопрано-саксофон" },
  "tenor-sax": { en: "warm tenor saxophone played softly", ru: "Тенор-саксофон" },
  clarinet: { en: "warm clarinet", ru: "Кларнет" },
  cello: { en: "warm solo cello", ru: "Виолончель соло" },
  violin: { en: "tender solo violin", ru: "Скрипка соло" },
  strings: { en: "soft string ensemble", ru: "Струнный ансамбль" },
  pad: { en: "warm evolving synth pad", ru: "Синтезаторный пэд" },
  pluck: { en: "soft synth pluck arpeggios", ru: "Синт-плак арпеджио" },
  bells: { en: "glassy bell tones", ru: "Стеклянные колокольчики" },
  celesta: { en: "twinkling celesta", ru: "Челеста" },
  "music-box": { en: "gentle music box", ru: "Музыкальная шкатулка" },
  glock: { en: "soft glockenspiel", ru: "Глокеншпиль" },
  handpan: { en: "resonant handpan", ru: "Хэндпан" },
  oud: { en: "soft plucked oud", ru: "Уд" },
  ukulele: { en: "sunny ukulele", ru: "Укулеле" },
  "pedal-steel": { en: "dreamy pedal steel guitar", ru: "Педал-стил гитара" },
  mellotron: { en: "airy mellotron flute", ru: "Меллотрон (флейта)" },
  choir: { en: "wordless airy choir pad", ru: "Хор без слов (пэд)" },
};

/** Ударные: чистая органика, 2–3 элемента, тихо в миксе (правила скила). */
export const DRUMS: Record<string, { en: string; ru: string; kick: boolean; none?: boolean }> = {
  "felt-brush": {
    en: "felt kick kept quiet and low in the mix, light brushes on the snare, soft shaker",
    ru: "Войлочный кик (тихо), щётки, шейкер",
    kick: true,
  },
  "brush-ride": {
    en: "soft brushed kit kept quiet in the mix, gentle rim click, light ride",
    ru: "Щётки, рим-клик, лёгкий райд",
    kick: false,
  },
  bossa: {
    en: "soft bossa-style kick kept low in the mix, cross-stick rim, delicate shaker",
    ru: "Босса-ритм: кик, кросс-стик, шейкер",
    kick: true,
  },
  conga: {
    en: "gentle conga taps and soft shaker, with a very light kick kept low in the mix",
    ru: "Конги, шейкер, лёгкий кик",
    kick: true,
  },
  "swing-lofi": {
    en: "soft swung kick kept low in the mix, brushed snare, delicate hi-hat",
    ru: "Свинг-кик (тихо), щётки, тонкий хэт",
    kick: true,
  },
  snaps: {
    en: "muted kick kept low in the mix, soft finger snaps, quiet hand percussion",
    ru: "Щелчки пальцев, тихая перкуссия",
    kick: true,
  },
  tambourine: {
    en: "quiet kick kept low in the mix, soft tambourine, light shaker",
    ru: "Тихий кик, бубен, шейкер",
    kick: true,
  },
  "house-soft": {
    en: "soft four-on-the-floor felt kick kept quiet and low in the mix, light closed hi-hat, gentle clap",
    ru: "Мягкий хаус-кик (тихо), хэт, хлопок",
    kick: true,
  },
  triphop: {
    en: "relaxed felt kick kept low in the mix, soft brushed snare, quiet hi-hat",
    ru: "Расслабленный кик, щётки, тихий хэт",
    kick: true,
  },
  "rim-hat": {
    en: "soft rim click and brushed hi-hat, no kick drum",
    ru: "Рим-клик и хэт, без кика",
    kick: false,
  },
  "shaker-only": {
    en: "a single soft shaker and light finger percussion, no kick drum",
    ru: "Шейкер и лёгкая перкуссия, без кика",
    kick: false,
  },
  none: {
    en: "no drums, the gentle pulse carried by slowly breathing pads",
    ru: "Без ударных (пульс на падах)",
    kick: false,
    none: true,
  },
};

/** Бас — натуральный, без суб-баса. */
export const BASSES: Record<string, { en: string; ru: string }> = {
  upright: { en: "warm upright bass", ru: "Контрабас" },
  "round-electric": { en: "round electric bass", ru: "Округлый электробас" },
  fretless: { en: "soft fretless bass", ru: "Безладовый бас" },
  "finger-bass": { en: "mellow fingerstyle electric bass", ru: "Бас пальцами" },
  "acoustic-bass": { en: "gentle acoustic bass guitar", ru: "Акустический бас" },
  "cello-low": { en: "low sustained cello notes", ru: "Низкая виолончель" },
  "pad-low": { en: "a soft low pad tone instead of a bass line", ru: "Низкий пэд вместо баса" },
};

export const ROOMS: string[] = [
  "natural room reverb in a warm wooden studio",
  "a soft plate reverb with a gentle tail",
  "the intimate air of a small jazz club",
  "the airy reverb of a sunlit marble hall",
  "a natural stone-chapel reverb, soft and distant",
  "the close, warm sound of a small listening room",
  "gentle hall reverb with a long, quiet decay",
  "a soft natural reverb with the open feel of a seaside terrace",
  "a cosy living-room acoustic with natural reverb",
  "wide, gentle stereo space with natural room reverb",
];

export const TEXTURES: Record<string, string> = {
  tape: "Subtle warm tape-like softness and gentle room tone.",
  space: "Slow evolving textures with plenty of space between the notes.",
  breath: "Slow, spacious phrasing with plenty of silence between the notes.",
  shimmer: "A faint shimmer of high pads far in the background.",
  sway: "A relaxed, gently swung feel.",
};

export const ROOTS = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
export const MODES: ModeId[] = ["major", "minor", "dorian", "lydian", "mixolydian"];

export const DEFECT_REASONS: { id: string; ru: string }[] = [
  { id: "clip", ru: "Хрип / клиппинг" },
  { id: "drums", ru: "Грязные ударные" },
  { id: "bass", ru: "Слишком много баса" },
  { id: "artifacts", ru: "Искажения / артефакты" },
  { id: "silence", ru: "Обрыв / тишина" },
  { id: "style", ru: "Не тот стиль / настроение" },
  { id: "other", ru: "Другое" },
];

export const STATUS_LABELS: Record<string, string> = {
  queued: "В очереди",
  generating: "Генерируется",
  review: "На проверке",
  approved: "Принят",
  defect: "Брак",
  failed: "Ошибка",
};

export const STYLE_BY_ID = Object.fromEntries(STYLES.map((s) => [s.id, s])) as Record<StyleId, StyleDef>;
export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<ZoneId, ZoneDef>;
export const DAYPART_BY_ID = Object.fromEntries(DAYPARTS.map((d) => [d.id, d])) as Record<DaypartId, DaypartDef>;

const SUBGENRE_INDEX: Record<string, Named> = {};
for (const s of STYLES) for (const g of s.subgenres) SUBGENRE_INDEX[g.id] = g;
export const SUBGENRE_BY_ID = SUBGENRE_INDEX;

export const styleRu = (id: string) => STYLE_BY_ID[id as StyleId]?.ru ?? id;
export const zoneRu = (id: string) => ZONE_BY_ID[id as ZoneId]?.ru ?? id;
export const daypartRu = (id: string) => DAYPART_BY_ID[id as DaypartId]?.ru ?? id;
export const subgenreRu = (id: string) => SUBGENRE_BY_ID[id]?.ru ?? id;
export const leadRu = (id: string) => LEADS[id]?.ru ?? id;
export const drumsRu = (id: string) => DRUMS[id]?.ru ?? id;
export const bassRu = (id: string) => BASSES[id]?.ru ?? id;
export const defectRu = (id: string | null | undefined) => DEFECT_REASONS.find((r) => r.id === id)?.ru ?? "";

export function defaultStyleShares(): Record<StyleId, number> {
  return Object.fromEntries(STYLES.map((s) => [s.id, s.share])) as Record<StyleId, number>;
}
