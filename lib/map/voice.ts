export type NearbyCategory =
  | "restaurant"
  | "cafe"
  | "hospital"
  | "fuel"
  | "charging"
  | "hotel"
  | "atm"
  | "bank"
  | "pharmacy"
  | "parking"
  | "mall"
  | "attraction"
  | "station";

export const NEARBY: { id: NearbyCategory; label: string; query: string }[] = [
  { id: "restaurant", label: "Restaurants", query: "restaurant" },
  { id: "cafe", label: "Cafes", query: "cafe" },
  { id: "hospital", label: "Hospitals", query: "hospital" },
  { id: "fuel", label: "Petrol stations", query: "fuel" },
  { id: "charging", label: "EV charging", query: "charging station" },
  { id: "hotel", label: "Hotels", query: "hotel" },
  { id: "atm", label: "ATMs", query: "atm" },
  { id: "bank", label: "Banks", query: "bank" },
  { id: "pharmacy", label: "Pharmacies", query: "pharmacy" },
  { id: "parking", label: "Parking", query: "parking" },
  { id: "mall", label: "Shopping centres", query: "mall" },
  { id: "attraction", label: "Attractions", query: "attraction" },
  { id: "station", label: "Transit stations", query: "station" },
];

export type VoiceIntent =
  | { type: "navigate"; query: string }
  | { type: "nearby"; category: NearbyCategory }
  | { type: "home" }
  | { type: "work" }
  | { type: "unknown"; text: string };

const NEARBY_WORDS: { category: NearbyCategory; words: string[] }[] = [
  { category: "hospital", words: ["hospital", "hospitals", "अस्पताल"] },
  { category: "fuel", words: ["petrol", "gas station", "fuel", "पेट्रोल"] },
  { category: "restaurant", words: ["restaurant", "restaurants", "रेस्तरां"] },
  { category: "cafe", words: ["cafe", "cafes", "coffee"] },
  { category: "charging", words: ["charging", "ev"] },
  { category: "hotel", words: ["hotel", "hotels"] },
  { category: "atm", words: ["atm", "atms"] },
  { category: "bank", words: ["bank", "banks"] },
  { category: "pharmacy", words: ["pharmacy", "chemist"] },
  { category: "parking", words: ["parking"] },
  { category: "mall", words: ["mall", "shopping"] },
  { category: "attraction", words: ["attraction", "tourist"] },
  { category: "station", words: ["station", "metro", "bus stop"] },
];

/** Turns a transcript into a suggestion. It never starts navigation by itself. */
export function parseVoiceCommand(transcript: string): VoiceIntent {
  const text = transcript.trim().replace(/\s+/g, " ");
  const lower = text.toLowerCase();
  if (!lower) return { type: "unknown", text: "" };
  if (/\b(home|घर)\b/.test(lower) && /navigate|take me|चलो|ले चलो|जाओ/.test(lower)) return { type: "home" };
  if (/\b(work|office|ऑफिस|दफ्तर)\b/.test(lower) && /navigate|take me|चलो|ले चलो|जाओ/.test(lower)) return { type: "work" };
  if (/nearby|near me|पास|आसपास|find|show|दिखाओ|ढूंढो|ढूँढो/.test(lower)) {
    const match = NEARBY_WORDS.find((item) => item.words.some((word) => lower.includes(word)));
    if (match) return { type: "nearby", category: match.category };
  }
  const navigate = text.match(/^(?:navigate to|take me to|directions to|go to)\s+(.+)$/i);
  if (navigate?.[1]) return { type: "navigate", query: navigate[1].trim() };
  const hindi = text.match(/^(?:मुझे\s+)?(.+?)\s+(?:ले चलो|चलो|जाओ)$/);
  if (hindi?.[1] && !/पास|अस्पताल|पेट्रोल|रेस्तरां/.test(hindi[1])) return { type: "navigate", query: hindi[1].trim() };
  return { type: "unknown", text };
}
