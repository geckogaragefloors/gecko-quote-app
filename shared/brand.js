export const BRAND = {
  name: "Gecko Garage Floors",
  legal: "Gecko Garage Floors LLC",
  owners: "Jacob & Grant Porter",
  green: "#50CB12",
  address: "17601 E San Tan Blvd, Queen Creek, AZ 85142",
  phone: "480-818-5009",
  phoneTel: "+14808185009",
  jacobPhone: "480-208-5719",
  jacobTel: "+14802085719",
  email: "geckogaragefloors@gmail.com",
  website: "www.geckogaragefloors.com",
  websiteUrl: "https://www.geckogaragefloors.com",
  roc: "329666",
};

export const FLAKE_COLORS = [
  { id: "california-gray", name: "California Gray", file: "flake-california-gray.jpg", popular: true },
  { id: "cabin-fever", name: "Cabin Fever", file: "flake-cabin-fever.jpg" },
  { id: "tidal-wave", name: "Tidal Wave", file: "flake-tidal-wave.jpg" },
  { id: "shoreline", name: "Shoreline", file: "flake-shoreline.jpg" },
  { id: "creekbed", name: "Creekbed", file: "flake-creekbed.jpg" },
  { id: "saddle-tan", name: "Saddle Tan", file: "flake-saddle-tan.jpg" },
  { id: "tuxedo", name: "Tuxedo", file: "flake-tuxedo.jpg" },
  { id: "midnight", name: "Midnight", file: "flake-midnight.jpg" },
  { id: "raven", name: "Raven", file: "flake-raven.jpg" },
];

export const HYBRID_COLORS = [
  { id: "sandstone", name: "Sandstone", file: "hybrid-sandstone.jpg" },
  { id: "limestone", name: "Limestone", file: "hybrid-limestone.jpg" },
  { id: "acadia", name: "Acadia", file: "hybrid-acadia.jpg" },
  { id: "quartzite", name: "Quartzite", file: "hybrid-quartzite.jpg" },
  { id: "shale", name: "Shale", file: "hybrid-shale.jpg" },
  { id: "turquoise", name: "Turquoise", file: "hybrid-turquoise.jpg" },
  { id: "garnet", name: "Garnet", file: "hybrid-garnet.jpg" },
  { id: "slate", name: "Slate", file: "hybrid-slate.jpg" },
  { id: "carbon", name: "Carbon", file: "hybrid-carbon.jpg" },
];

export const TIERS = {
  good: {
    key: "good",
    level: "Good",
    name: "Essential Floor-Only",
    summary: "Our full flake system on the main garage floor.",
  },
  better: {
    key: "better",
    level: "Better",
    name: "Gecko Signature Full Flake System",
    summary: "Our standard system, the floor most Gecko customers choose.",
    popular: true,
  },
  best: {
    key: "best",
    level: "Best",
    name: "Ultimate Double-Clear Protection",
    summary: "Everything in Better, plus a second clear coat on Day 2.",
  },
};

export function findColor(id) {
  const flake = FLAKE_COLORS.find((color) => color.id === id);
  if (flake) return { ...flake, type: "flake" };
  const hybrid = HYBRID_COLORS.find((color) => color.id === id);
  if (hybrid) return { ...hybrid, type: "hybrid" };
  return null;
}

export function pricesFromSqft(sqft, hybridRate = 0.25) {
  const sq = Math.round(Number(sqft));
  const rate = Number(hybridRate);
  const priceBetter = Math.round(sq * 5);
  return {
    priceGood: Math.max(0, priceBetter - 150),
    priceBetter,
    priceBest: priceBetter + 300,
    hybridUpcharge: Math.max(0, Math.round(sq * rate)),
  };
}

export function tierPrice(quote, tier) {
  if (tier === "good") return quote.priceGood;
  if (tier === "best") return quote.priceBest;
  return quote.priceBetter;
}

export function selectionTotal(quote, tier, color) {
  const base = tierPrice(quote, tier);
  const hybrid = color?.type === "hybrid" ? Number(quote.hybridUpcharge) || 0 : 0;
  return { base, hybrid, total: base + hybrid };
}

export function firstName(fullName) {
  const cleaned = String(fullName || "")
    .replace(/&/g, " and ")
    .trim();
  const token = cleaned.split(/\s+/)[0] || "there";
  return token.replace(/,$/, "");
}

export function garagePhrase(label) {
  const source = String(label || "garage").trim() || "garage";
  return source.replace(/\bGarage\b/g, "garage").replace(/\bCar\b/g, "car");
}
