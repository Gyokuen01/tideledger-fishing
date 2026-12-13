// Tideledger — species, spots, gear and the day's orders.
// Every name, price and habit below is invented for this game.

export const SPECIES = [
  { id: "sprat",    name: "Puddle Sprat",    rarity: 0, base: 3,   kg: [0.1, 0.5],  fight: 0.25, body: "#b9c9c2", fin: "#7fa39a", belly: "#eef3ec", spots: [0, 1],    hours: [0, 1, 2, 3], note: "Bites anything. Pays almost nothing." },
  { id: "emberfin", name: "Emberfin",        rarity: 1, base: 9,   kg: [0.4, 1.6],  fight: 0.45, body: "#e07840", fin: "#b34a26", belly: "#ffd9a8", spots: [0, 1],    hours: [0, 2],       note: "Warm as a coal at dawn and dusk." },
  { id: "mossback", name: "Mossback",        rarity: 1, base: 11,  kg: [0.8, 2.8],  fight: 0.55, body: "#5d7a4a", fin: "#3c5630", belly: "#cfd8ae", spots: [0],       hours: [1, 2],       note: "A slow green lump with opinions." },
  { id: "brassbream", name: "Brass Bream",   rarity: 1, base: 13,  kg: [0.6, 2.2],  fight: 0.5,  body: "#c9a24d", fin: "#96702c", belly: "#f4e3b2", spots: [1, 2],    hours: [1, 2],       note: "Rings faintly against the bucket." },
  { id: "velveteel", name: "Velvet Eel",     rarity: 2, base: 24,  kg: [0.7, 3.0],  fight: 0.8,  body: "#4a3a63", fin: "#2e2444", belly: "#9a86c4", spots: [0, 2],    hours: [3, 2],       note: "Slips like a ribbon off a gift." },
  { id: "lanternpike", name: "Lantern Pike", rarity: 2, base: 28,  kg: [1.2, 4.2],  fight: 0.85, body: "#3f7d8c", fin: "#26525f", belly: "#ffe9a3", spots: [1, 2],    hours: [2, 3],       note: "Its belly glows when it runs." },
  { id: "pearlcat", name: "Pearl Catfish",   rarity: 2, base: 32,  kg: [1.5, 5.0],  fight: 0.9,  body: "#8d93a8", fin: "#5d637c", belly: "#f2ecdf", spots: [2],       hours: [3, 1],       note: "Whiskers like harbour rope." },
  { id: "stormtrout", name: "Storm Trout",   rarity: 3, base: 55,  kg: [1.0, 3.6],  fight: 1.15, body: "#5b7fa6", fin: "#35506e", belly: "#dfe9f2", spots: [2, 1],    hours: [0, 3],       note: "Arrives with the weather, leaves faster." },
  { id: "gilded",   name: "Gilded Bream",    rarity: 3, base: 72,  kg: [0.9, 2.6],  fight: 1.0,  body: "#e3b93c", fin: "#b3861d", belly: "#fff3c4", spots: [1],       hours: [1],          note: "Noon sun, caught and kept." },
  { id: "inkray",   name: "Ink Ray",         rarity: 3, base: 84,  kg: [2.0, 6.5],  fight: 1.25, body: "#2c3247", fin: "#171c2b", belly: "#aeb8d4", spots: [2],       hours: [3],          note: "Writes its name in the dark water." },
  { id: "crown",    name: "Crown Sturgeon",  rarity: 4, base: 160, kg: [4.0, 11.0], fight: 1.5,  body: "#6e5a44", fin: "#46382a", belly: "#e8d9bd", spots: [2],       hours: [2, 3],       note: "Older than the pier. It knows." },
  { id: "comet",    name: "Comet Carp",      rarity: 4, base: 210, kg: [1.4, 4.0],  fight: 1.35, body: "#d8546e", fin: "#9c2f47", belly: "#ffe3c9", spots: [0, 1, 2], hours: [2],          note: "One dusk in a hundred, it streaks." },
];

export const RARITY = [
  { label: "Common",    color: "#a9bdb2", weight: 46 },
  { label: "Uncommon",  color: "#7fd08a", weight: 27 },
  { label: "Rare",      color: "#6fb7e8", weight: 16 },
  { label: "Epic",      color: "#c792ea", weight: 8 },
  { label: "Legendary", color: "#ffc857", weight: 3 },
];

export const SPOTS = [
  {
    name: "Reed Shallows", key: "1",
    blurb: "Warm, weedy, forgiving. Sprats and emberfins.",
    depth: 0.32, biteRate: 1.25, sizeBonus: 0.9,
    sky: ["#f7c98b", "#f2e3b8"], hill: "#7d9b6a", hillFar: "#a8bd8d",
    waterTop: "#5fa8a0", waterDeep: "#1f5f63", reed: "#4d7a4a",
  },
  {
    name: "Lantern Pier", key: "2",
    blurb: "Boards, gulls and brass. The town fishes here.",
    depth: 0.55, biteRate: 1.0, sizeBonus: 1.05,
    sky: ["#f4a56b", "#f7d9a0"], hill: "#6b7f63", hillFar: "#9aa87e",
    waterTop: "#4d93a8", waterDeep: "#174e66", reed: "#3f6b4d",
  },
  {
    name: "Deep Channel", key: "3",
    blurb: "Cold black water. Things with crowns below.",
    depth: 0.85, biteRate: 0.72, sizeBonus: 1.3,
    sky: ["#8d7bb8", "#e8a37c"], hill: "#4a4a6b", hillFar: "#76719b",
    waterTop: "#33648c", waterDeep: "#0d2c47", reed: "#2e4a44",
  },
];

// Four watches of the day. The palette is lerped between them as time passes.
export const WATCHES = [
  { name: "Dawn",  skyTop: "#7fb2d9", skyLow: "#f7d9a8", sun: "#fff2c4", sunY: 0.30, glow: 0.35, tint: "rgba(255,190,120,0.10)" },
  { name: "Noon",  skyTop: "#5fa8dd", skyLow: "#cfeaf2", sun: "#fffbe8", sunY: 0.12, glow: 0.15, tint: "rgba(255,255,255,0.00)" },
  { name: "Dusk",  skyTop: "#5a4a8c", skyLow: "#f28c5a", sun: "#ffb066", sunY: 0.42, glow: 0.75, tint: "rgba(242,120,70,0.14)" },
  { name: "Night", skyTop: "#101c38", skyLow: "#2c3d63", sun: "#e8ecf7", sunY: 0.16, glow: 1.0,  tint: "rgba(30,50,110,0.22)" },
];

export const BAITS = [
  { id: "crumb", name: "Bread Crumb",  price: 0,  bite: 1.0,  rare: 1.0,  blurb: "Free. The sprats approve." },
  { id: "worm",  name: "Garden Worm",  price: 6,  bite: 1.35, rare: 1.15, blurb: "Honest bait, honest fish." },
  { id: "grub",  name: "Glow Grub",    price: 18, bite: 1.5,  rare: 1.7,  blurb: "Shines. Rare things notice." },
  { id: "paste", name: "Royal Paste",  price: 45, bite: 1.8,  rare: 2.6,  blurb: "Smells like a banquet hall." },
];

export const GEAR = [
  { id: "line", name: "Braided Line", max: 3, prices: [40, 90, 180], blurb: "+35% line strength each tier." },
  { id: "reel", name: "Swift Reel",   max: 3, prices: [35, 80, 160], blurb: "+30% reel speed each tier." },
  { id: "rod",  name: "Supple Rod",   max: 3, prices: [50, 110, 220], blurb: "Tension builds 25% slower." },
];

export const ORDER_GIVERS = [
  { who: "Mira the baker",  want: "emberfin",    n: 2, bonus: 35, line: "Emberfin pie sells out by nine." },
  { who: "Old Tam",         want: "mossback",    n: 2, bonus: 40, line: "For the soup. Don't ask." },
  { who: "The ferryman",    want: "lanternpike", n: 1, bonus: 60, line: "A light that swims. For the crossing." },
  { who: "Sister Wren",     want: "brassbream",  n: 3, bonus: 55, line: "The chapel bell fund, bless you." },
  { who: "Captain Ivo",     want: "pearlcat",    n: 1, bonus: 80, line: "Crew morale. Whiskers and all." },
  { who: "The night cook",  want: "velveteel",   n: 2, bonus: 90, line: "Midnight menu. Velvet, sliced thin." },
];

export const CATCH_QUIPS = [
  "Into the ledger it goes.",
  "The bucket approves.",
  "Worth every wet sleeve.",
  "A fine entry for today.",
  "The gulls are jealous.",
  "Priced, counted, kept.",
];

export const ESCAPE_QUIPS = [
  "Gone, with a story to tell.",
  "The line sings, then silence.",
  "It keeps the hook as a souvenir.",
  "So close the spray reached you.",
];
