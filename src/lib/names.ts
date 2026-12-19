import type { DaypartId, StyleId, ZoneId } from "./catalog";

type Rng = () => number;

const pick = <T,>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length)];

const ADJ = [
  "Velvet", "Amber", "Golden", "Quiet", "Soft", "Silver", "Slow", "Gentle", "Hushed", "Warm", "Misty", "Coastal",
  "Ivory", "Linen", "Marble", "Cedar", "Honeyed", "Moonlit", "Sunlit", "Drifting", "Floating", "Tender", "Distant",
  "Opal", "Pearl", "Saffron", "Indigo", "Coral", "Jade", "Willow", "Hidden", "Open", "Fading", "Glowing", "Secret",
  "Silent", "Lazy", "Easy", "Calm", "Pale", "Rosewater", "Satin", "Citrus", "Salted", "Sandy", "Verdant", "Crystal",
  "Starlit", "Lunar", "Solar", "Faraway", "Little", "Late", "Early", "Sweet", "Tidal", "Wandering", "Blue", "Copper",
  "Sable", "Dusky", "Bright", "Weightless", "Breezy", "Mellow", "Gilded", "Painted", "Hazy", "Serene", "Subtle",
  "Graceful", "Lucid", "Evergreen", "Heartfelt", "Wistful", "Balmy", "Polished", "Feathered",
];

const NOUN = [
  "Horizon", "Tide", "Harbor", "Courtyard", "Veranda", "Lantern", "Orchard", "Breeze", "Palm", "Silk", "Postcard",
  "Passage", "Garden", "Balcony", "Suite", "Window", "Skyline", "Meadow", "Shoreline", "Lagoon", "Cove", "Terrace",
  "Atrium", "Fountain", "Mirror", "Compass", "Letter", "Ribbon", "Whisper", "Echo", "Ripple", "Feather", "Petal",
  "Blossom", "Lotus", "Orchid", "Jasmine", "Lavender", "Olive", "Fig", "Citron", "Cinnamon", "Honey", "Cloud",
  "Mist", "Moon", "Sun", "Star", "Comet", "Dune", "Island", "Bay", "Pier", "Boardwalk", "Promenade", "Boulevard",
  "Gallery", "Candle", "Ember", "Glow", "Haze", "Drift", "Daydream", "Reverie", "Memory", "Journey", "Voyage",
  "Passport", "Suitcase", "Carousel", "Staircase", "Doorway", "Threshold", "Hideaway", "Retreat", "Sanctuary",
  "Oasis", "Haven", "Hammock", "Parasol", "Sailboat", "Lighthouse", "Seashell", "Pebble", "Bamboo", "Fern", "Moss",
  "River", "Brook", "Waterfall", "Canopy", "Tapestry", "Melody", "Lullaby", "Serenade", "Interlude", "Waltz",
];

const ZONE_WORDS: Record<ZoneId, string[]> = {
  reception: ["Welcome", "Arrival", "Check-In", "Concierge", "Guest Book", "Room Key", "Front Desk", "Greeting"],
  lobby: ["Lobby", "Atrium", "Marble Hall", "Chandelier", "Grand Foyer", "Revolving Door", "Foyer", "Lounge Chairs"],
  restaurant: ["Table for Two", "Candlelight", "Dinner Service", "Wine List", "Terrace Table", "Tasting Menu", "Breakfast Room", "Bistro"],
  spa: ["Steam", "Still Water", "Lotus Pool", "Stone Garden", "Salt Room", "Poolside", "Sundeck", "Infinity Pool"],
  bar: ["Nightcap", "Last Call", "Cocktail Hour", "Amber Glass", "Rooftop Bar", "Midnight Menu", "Velvet Booth", "Piano Bar"],
};

const DAYPART_WORDS: Record<DaypartId, string[]> = {
  morning: ["Sunrise", "Daybreak", "Dawn", "First Light", "Early Dew", "Morning Coffee"],
  day: ["Noon", "Afternoon", "Midday", "Siesta", "High Sun", "Daylight"],
  sunset: ["Sunset", "Golden Hour", "Dusk", "Twilight", "Afterglow"],
  evening: ["Evening", "Lamplight", "Nightfall", "Early Dark", "Supper Hour"],
  night: ["Midnight", "After Hours", "Small Hours", "Moonlight", "Nocturne", "Starlight"],
};

const STYLE_WORDS: Record<StyleId, string[]> = {
  lounge: ["Cabana", "Soiree", "Salon", "Swing", "Cocktail", "Jazz Club"],
  relax: ["Breath", "Stillness", "Peace", "Rest", "Calm", "Unwind"],
  chillout: ["Sunset Beach", "Cove", "Chill", "Bay Breeze", "Beach Club", "Seaside"],
  downtempo: ["Pulse", "Groove", "Undertow", "Slow Motion", "Low Light", "Afterglow"],
  ambient: ["Aurora", "Haze", "Expanse", "Atmosphere", "Stillwater", "Horizon Line"],
  indie: ["Porch", "Postcard", "Letters", "Polaroid", "Mixtape", "Front Porch"],
  lofi: ["Notebook", "Study Desk", "Cassette", "Window Seat", "Night Shift", "Coffee Cup"],
};

const TAILS = ["II", "Reprise", "Suite", "Interlude", "Variation", "Revisited", "Redux", "Coda", "Prelude", "Epilogue"];

function raw(rng: Rng, ctx: { style: StyleId; zone: ZoneId; daypart: DaypartId }): string {
  const noun = () => pick(rng, rng() < 0.2 ? STYLE_WORDS[ctx.style] : NOUN);
  const r = rng();
  if (r < 0.2) return `${pick(rng, ADJ)} ${noun()}`;
  if (r < 0.34) return `${pick(rng, ADJ)} ${pick(rng, ZONE_WORDS[ctx.zone])}`;
  if (r < 0.46) return `${pick(rng, DAYPART_WORDS[ctx.daypart])} ${pick(rng, NOUN)}`;
  if (r < 0.58) return `${pick(rng, NOUN)} at ${pick(rng, DAYPART_WORDS[ctx.daypart])}`;
  if (r < 0.7) return `${pick(rng, ADJ)} ${pick(rng, NOUN)} ${pick(rng, NOUN)}`;
  if (r < 0.8) return `The ${pick(rng, ADJ)} ${noun()}`;
  if (r < 0.88) return `${pick(rng, NOUN)} & ${pick(rng, NOUN)}`;
  if (r < 0.94) return `${pick(rng, ZONE_WORDS[ctx.zone])} ${pick(rng, DAYPART_WORDS[ctx.daypart])}`;
  return `${pick(rng, ADJ)} ${pick(rng, STYLE_WORDS[ctx.style])}`;
}

/** Уникальное английское название. `used` содержит названия в нижнем регистре и пополняется. */
export function makeTitle(
  rng: Rng,
  used: Set<string>,
  ctx: { style: StyleId; zone: ZoneId; daypart: DaypartId },
): string {
  for (let i = 0; i < 40; i++) {
    const t = raw(rng, ctx);
    if (!used.has(t.toLowerCase())) {
      used.add(t.toLowerCase());
      return t;
    }
  }
  // Резерв: добавляем «хвост», затем номер.
  const base = raw(rng, ctx);
  for (const tail of TAILS) {
    const t = `${base} ${tail}`;
    if (!used.has(t.toLowerCase())) {
      used.add(t.toLowerCase());
      return t;
    }
  }
  let n = 2;
  while (used.has(`${base} ${n}`.toLowerCase())) n++;
  const t = `${base} ${n}`;
  used.add(t.toLowerCase());
  return t;
}
