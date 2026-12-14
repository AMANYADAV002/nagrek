export type GuidedCity = {
  name: string;
  latitude: number;
  longitude: number;
  dishes: string[];
};

/** Known centres so a city click can move the map before a geocoder answers. Dishes are editorial, not ratings. */
export const CITY_GUIDE: GuidedCity[] = [
  { name: "Bengaluru", latitude: 12.9716, longitude: 77.5946, dishes: ["Masala dosa", "Bisi bele bath", "Filter coffee", "Mangalorean fish"] },
  { name: "Mysuru", latitude: 12.2958, longitude: 76.6394, dishes: ["Mysore pak", "Mysore masala dosa"] },
  { name: "Mumbai", latitude: 19.076, longitude: 72.8777, dishes: ["Vada pav", "Pav bhaji", "Bombay sandwich"] },
  { name: "Delhi", latitude: 28.6139, longitude: 77.209, dishes: ["Chole bhature", "Butter chicken", "Chaat"] },
  { name: "Hyderabad", latitude: 17.385, longitude: 78.4867, dishes: ["Hyderabadi biryani", "Haleem", "Irani chai"] },
  { name: "Chennai", latitude: 13.0827, longitude: 80.2707, dishes: ["Chettinad chicken", "Filter coffee", "Idli"] },
  { name: "Kolkata", latitude: 22.5726, longitude: 88.3639, dishes: ["Rosogolla", "Kathi roll", "Macher jhol"] },
  { name: "Pune", latitude: 18.5204, longitude: 73.8567, dishes: ["Misal pav", "Puran poli"] },
  { name: "Jaipur", latitude: 26.9124, longitude: 75.7873, dishes: ["Dal baati churma", "Pyaaz kachori"] },
  { name: "Ahmedabad", latitude: 23.0225, longitude: 72.5714, dishes: ["Gujarati thali", "Dhokla"] },
  { name: "Kochi", latitude: 9.9312, longitude: 76.2673, dishes: ["Karimeen pollichathu", "Appam and stew"] },
  { name: "Goa", latitude: 15.2993, longitude: 74.124, dishes: ["Fish curry rice", "Prawn balchao"] },
  { name: "Lucknow", latitude: 26.8467, longitude: 80.9462, dishes: ["Galouti kebab", "Tunday kebab"] },
  { name: "Chandigarh", latitude: 30.7333, longitude: 76.7794, dishes: ["Chole bhature", "Butter chicken"] },
];

export function dishesFor(name: string, cuisineTags: string[]): string[] {
  const known = CITY_GUIDE.find((city) => city.name.toLowerCase() === name.trim().toLowerCase());
  if (known) return known.dishes;
  const tags = [...new Set(cuisineTags.map((tag) => tag.trim()).filter(Boolean))].slice(0, 6);
  return tags;
}
