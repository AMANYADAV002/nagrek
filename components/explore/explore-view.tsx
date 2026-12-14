"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BadgeCheck, Gift, MapPin, Music2, Plus, Star } from "lucide-react";
import { toast } from "sonner";
import { Chip } from "@/components/glass/chip";
import { GlassCard } from "@/components/glass/glass-card";
import { GradientButton } from "@/components/glass/gradient-button";
import { PageHeader } from "@/components/glass/section-heading";
import { EmptyState } from "@/components/glass/states";
import { Stagger, StaggerItem } from "@/components/motion/stagger";
import type { AmbientSynth } from "@/lib/audio/synth";
import { LoadMap } from "@/components/map/load-map";
import type { MapTools } from "@/components/map/map-tools";
import { exploreAround, searchPlaces } from "@/lib/actions/maps";
import { whenCurrent } from "@/lib/map/abortable";
import { CITY_GUIDE, dishesFor } from "@/lib/data/city-guide";
import { cravingEmoji } from "@/lib/data/cravings";
import { haversineMeters } from "@/lib/map/measure";
import type { PlaceHit } from "@/lib/map/photon";
import { uid } from "@/lib/format";
import { addWish } from "@/lib/actions/account";
import { backendEnabled } from "@/lib/supabase/env";
import { places } from "@/lib/mock/places";
import { useDraft } from "@/lib/draft";
import { updateSession, useSession } from "@/lib/mock/session";

const nearbyCategories = [
  { label: "Restaurants", query: "restaurant" },
  { label: "Cafes", query: "cafe" },
  { label: "Street food", query: "street food" },
  { label: "Shopping", query: "mall" },
  { label: "Attractions", query: "attraction" },
  { label: "Parks", query: "park" },
  { label: "Hotels", query: "hotel" },
  { label: "Petrol", query: "fuel" },
  { label: "Hospitals", query: "hospital" },
  { label: "Pharmacies", query: "pharmacy" },
  { label: "ATMs", query: "atm" },
  { label: "Grocery", query: "supermarket" },
  { label: "Entertainment", query: "cinema" },
  { label: "Gyms", query: "gym" },
];

/** Curated sponsors stay labelled. Nearby rows come from place search, with no invented ratings. */
export function ExploreView() {
  const session = useSession();
  const myCity = session?.preferences?.location.city;
  const [city, setCity] = useDraft("explore-city", "all");
  const [cuisine, setCuisine] = useDraft("explore-cuisine", "all");
  const [applied, setApplied] = useState({ city: "all", cuisine: "all" });
  const [ambient, setAmbient] = useState(false);
  const [near, setNear] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locNote, setLocNote] = useState("Location is used only to list places around you. You can pick a city instead.");
  const [nearbyQuery, setNearbyQuery] = useState("restaurant");
  const [nearby, setNearby] = useState<PlaceHit[]>([]);
  const [nearbyNote, setNearbyNote] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ latitude: number; longitude: number; name: string } | null>(null);
  const [cityQuery, setCityQuery] = useState("");
  const [guideCategory, setGuideCategory] = useState("food");
  const [guideState, setGuideState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [guideError, setGuideError] = useState<string | null>(null);
  const [dishes, setDishes] = useState<string[]>([]);
  const [guidePlaces, setGuidePlaces] = useState<PlaceHit[]>([]);
  const [activeCity, setActiveCity] = useState<string | null>(null);
  const synth = useRef<AmbientSynth | null>(null);
  const toolsRef = useRef<MapTools | null>(null);

  useEffect(() => () => synth.current?.close(), []);

  function askLocation() {
    if (!navigator.geolocation) {
      setLocNote("This browser has no location. Search still works on the map. Your position is not assumed.");
      return;
    }
    setLocNote("Waiting for the browser location prompt…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const fix = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setNear(fix);
        const accuracy = Math.round(pos.coords.accuracy);
        setLocNote(accuracy > 80
          ? `Location is on, within about ${accuracy} m. Nearby places use this point.`
          : `Location is on, within about ${accuracy} m.`);
      },
      (error) => setLocNote(error.code === 1
        ? "Location is blocked. Allow it for this site, or pick a city. The map will not guess where you are."
        : "Location could not be read. Pick a city instead."),
      { enableHighAccuracy: true, maximumAge: 20_000, timeout: 12_000 },
    );
  }

  async function openGuide(name: string, latitude: number, longitude: number, category = guideCategory) {
    setActiveCity(name);
    setGuideState("loading");
    setGuideError(null);
    setFocus({ latitude, longitude, name });
    toolsRef.current?.flyTo([longitude, latitude], 12.4);
    toolsRef.current?.setDestination([longitude, latitude], name);
    const areaCategory: Record<string, string> = {
      restaurant: "food",
      cafe: "cafes",
      attraction: "attractions",
      park: "parks",
      hotel: "hotels",
      fuel: "fuel",
      hospital: "hospitals",
      pharmacy: "pharmacies",
      food: "food",
      cafes: "cafes",
    };
    const result = await exploreAround({ name, latitude, longitude, category: areaCategory[category] ?? "food" });
    if (!result.ok) {
      setGuidePlaces([]);
      setDishes(dishesFor(name, []));
      setGuideState("error");
      setGuideError(result.error);
      return;
    }
    setDishes(result.dishes);
    setGuidePlaces(result.places);
    setGuideState("ready");
    toolsRef.current?.showPlaces(result.places.map((place) => ({ longitude: place.longitude, latitude: place.latitude, name: place.name })));
  }

  useEffect(() => {
    if (!near || nearbyQuery.trim().length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void whenCurrent(controller.signal, searchPlaces(nearbyQuery, near)).then((result) => {
        if (!result) return;
        if (!result.ok) {
          setNearby([]);
          setNearbyNote(result.error);
          return;
        }
        const close = result.places.filter((place) => haversineMeters(
          [near.longitude, near.latitude],
          [place.longitude, place.latitude],
        ) < 25_000);
        setNearby(close);
        setNearbyNote(close.length ? null : "Nothing matched within 25 km of that point.");
      });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [near, nearbyQuery]);

  // Chips update immediately. The list follows a moment later so a fast tap doesn't rebuild it twice.
  useEffect(() => {
    const t = setTimeout(() => setApplied({ city, cuisine }), 200);
    return () => clearTimeout(t);
  }, [city, cuisine]);

  async function toggleAmbient() {
    if (ambient) {
      synth.current?.stop();
      setAmbient(false);
      return;
    }
    if (!synth.current) {
      const { AmbientSynth } = await import("@/lib/audio/synth");
      synth.current = new AmbientSynth();
      synth.current.setVolume(0.35);
    }
    await synth.current.start("piano");
    setAmbient(true);
  }

  const cities = [...new Set(places.map((p) => p.city))];
  const cuisines = [...new Set(places.map((p) => p.cuisine))];
  const effectiveCity = city === "all" && myCity && cities.includes(myCity) ? myCity : city;
  const listCity = applied.city === "all" && myCity && cities.includes(myCity) ? myCity : applied.city;
  const list = useMemo(
    () => places.filter((p) => (listCity === "all" || p.city === listCity) && (applied.cuisine === "all" || p.cuisine === applied.cuisine)),
    [listCity, applied.cuisine],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Discover"
        title={<>Explore <span className="text-brand">places</span></>}
        description="Restaurants and cafes worth sharing. Sponsored spots are tied to streak rewards."
        action={
          <GradientButton size="sm" variant={ambient ? "brand" : "glass"} onClick={toggleAmbient} aria-pressed={ambient}>
            <Music2 /> {ambient ? "Piano on" : "Ambient piano"}
          </GradientButton>
        }
      />

      <div className="space-y-3">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          <Chip selected={effectiveCity === "all"} onClick={() => setCity("all")} showCheck={false}>All cities</Chip>
          {cities.map((c) => (
            <Chip key={c} selected={effectiveCity === c} onClick={() => setCity(c)} showCheck={false}>
              <MapPin className="size-3.5" aria-hidden /> {c}
            </Chip>
          ))}
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          <Chip selected={cuisine === "all"} onClick={() => setCuisine("all")} showCheck={false}>All food</Chip>
          {cuisines.map((c) => (
            <Chip key={c} selected={cuisine === c} onClick={() => setCuisine(c)} showCheck={false}>
              {cravingEmoji[c] ?? "🍽️"} {c}
            </Chip>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-[#efd19c]/20 bg-[#10090d] p-4">
        <label className="block text-sm text-soft">
          Search cities
          <input
            value={cityQuery}
            onChange={(event) => setCityQuery(event.target.value)}
            placeholder="Bengaluru, Mysuru, or any city"
            className="mt-1 w-full rounded-2xl border border-white/15 bg-[#1b0d14] px-4 py-3 text-cream outline-none focus:border-[#efd19c]"
          />
        </label>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {CITY_GUIDE.filter((item) => item.name.toLowerCase().includes(cityQuery.trim().toLowerCase())).map((item) => (
            <Chip key={item.name} selected={activeCity === item.name} showCheck={false} onClick={() => void openGuide(item.name, item.latitude, item.longitude)}>
              {item.name}
            </Chip>
          ))}
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {nearbyCategories.map((item) => (
            <Chip
              key={item.query}
              selected={guideCategory === item.query}
              showCheck={false}
              onClick={() => {
                setGuideCategory(item.query);
                const chosen = CITY_GUIDE.find((city) => city.name === activeCity);
                if (chosen) void openGuide(chosen.name, chosen.latitude, chosen.longitude, item.query);
              }}
            >
              {item.label}
            </Chip>
          ))}
        </div>
        {guideState === "loading" && <p role="status" className="text-sm text-soft">Looking up places in {activeCity}…</p>}
        {guideState === "error" && <p role="alert" className="text-sm text-soft">{guideError}</p>}
        {guideState === "ready" && dishes.length === 0 && <p className="text-sm text-soft">No cuisine tags were published for these places.</p>}
        {dishes.length > 0 && (
          <p className="text-sm text-cream">Known dishes: {dishes.join(", ")}</p>
        )}
        {guideState === "ready" && guidePlaces.length === 0 && <p className="text-sm text-soft">No named places came back for that category.</p>}
        {guidePlaces.length > 0 && (
          <ul className="grid gap-2 md:grid-cols-2">
            {guidePlaces.map((place) => (
              <li key={place.id}>
                <button
                  type="button"
                  className="w-full rounded-xl border border-white/10 px-3 py-2 text-left hover:border-[#efd19c]"
                  onClick={() => {
                    setFocus({ latitude: place.latitude, longitude: place.longitude, name: place.name });
                    toolsRef.current?.flyTo([place.longitude, place.latitude], 15);
                  }}
                >
                  <span className="block text-sm text-cream">{place.name}</span>
                  <span className="block text-xs text-soft">{place.category || "place"}{place.address ? ` · ${place.address}` : ""}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <LoadMap variant="embedded" initialPin={focus} onReady={(tools) => { toolsRef.current = tools; }} />
      <p role="status" className="text-xs text-soft">{locNote}</p>
      <button type="button" className="rounded-full border border-[#efd19c]/40 px-4 py-2 text-sm text-cream" onClick={askLocation}>Use my location</button>
      <button
        type="button"
        className="rounded-full border border-[#efd19c]/40 px-4 py-2 text-sm text-cream"
        onClick={() => {
          const tools = toolsRef.current;
          if (!tools) return;
          const [longitude, latitude] = tools.getCenter();
          setNear({ latitude, longitude });
          setLocNote("Showing places around the map view. This is not your GPS position.");
        }}
      >
        Search this map area
      </button>
      <div className="space-y-3">
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {nearbyCategories.map((item) => (
            <Chip key={item.query} selected={nearbyQuery === item.query} showCheck={false} onClick={() => setNearbyQuery(item.query)}>
              {item.label}
            </Chip>
          ))}
        </div>
        <label className="block text-sm text-soft">
          Search near you
          <input
            value={nearbyQuery}
            onChange={(event) => {
              const value = event.target.value;
              setNearbyQuery(value);
              if (value.trim().length < 3) setNearby([]);
            }}
            className="mt-1 w-full rounded-2xl border border-white/15 bg-[#10090d] px-4 py-3 text-cream outline-none focus:border-[#efd19c]"
            aria-label="Search nearby places"
          />
        </label>
        {nearbyNote && <p role="status" className="text-sm text-soft">{nearbyNote}</p>}
        {nearby.length > 0 && (
          <ul className="grid gap-3 md:grid-cols-2">
            {nearby.map((place) => {
              const meters = near ? haversineMeters([near.longitude, near.latitude], [place.longitude, place.latitude]) : null;
              const distance = meters == null ? "" : meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
              return (
                <li key={place.id}>
                  <button
                    type="button"
                    className="w-full rounded-2xl border border-[#efd19c]/25 bg-[#1b0d14] p-4 text-left shadow-[0_12px_30px_rgba(0,0,0,0.35)] hover:border-[#efd19c]"
                    onClick={() => setFocus({ latitude: place.latitude, longitude: place.longitude, name: place.name })}
                  >
                    <span className="block font-medium text-cream">{place.name}</span>
                    <span className="mt-1 block text-sm text-soft">{place.address || "OpenStreetMap"}{place.category ? ` · ${place.category}` : ""}{distance ? ` · ${distance}` : ""}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <h2 className="font-heading text-2xl">Sponsored tables</h2>
      <p className="text-xs text-soft">These are Nagrek’s curated sponsors. A sponsor label is not a rating, and these cards are separate from the places found on the map.</p>

      {list.length === 0 ? (
        <EmptyState icon={<MapPin className="size-8" />} title="No places match" description="Try another city or cuisine." />
      ) : (
        <Stagger className="grid gap-4 md:grid-cols-2 lg:grid-cols-3" key={`${effectiveCity}-${cuisine}`}>
          {list.map((p) => (
            <StaggerItem key={p.id}>
              <GlassCard className="flex h-full flex-col gap-4 p-5 transition-transform hover:-translate-y-1">
                <div className="flex items-start justify-between gap-3">
                  <span className="grid size-14 place-items-center rounded-2xl bg-white/[0.06] text-3xl" aria-hidden>
                    {cravingEmoji[p.cuisine] ?? "🍽️"}
                  </span>
                  {p.sponsored && (
                    <span className="flex items-center gap-1 rounded-full bg-brand px-2.5 py-1 text-[10px] font-bold text-ink">
                      <BadgeCheck className="size-3" aria-hidden /> Sponsor
                    </span>
                  )}
                </div>
                <div className="flex-1">
                  <h2 className="text-lg font-medium">{p.name}</h2>
                  <p className="text-sm text-soft">
                    {p.cuisine} · {p.area}, {p.city} · {"₹".repeat(p.priceLevel)}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-sm">
                    <Star className="size-3.5 fill-peach text-peach" aria-hidden /> {p.rating}
                  </p>
                  {p.rewardHint && (
                    <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-peach/10 px-3 py-2 text-xs text-peach">
                      <Gift className="size-3.5" aria-hidden /> {p.rewardHint}
                    </p>
                  )}
                </div>
                <GradientButton
                  size="sm"
                  variant="glass"
                  onClick={() => {
                    const localId = uid("w");
                    const note = `${p.cuisine} in ${p.area}`;
                    updateSession((s) => ({
                      wishlist: [{ id: localId, kind: "place", title: p.name, note, sharedWith: [], createdAt: new Date().toISOString() }, ...s.wishlist],
                    }));
                    toast.success(`${p.name} added to your wish list`);
                    if (!backendEnabled()) return;
                    void addWish({ kind: "place", title: p.name, note }).then((saved) => {
                      if (!saved.ok) return toast.error(saved.error ?? "Could not save");
                      if (saved.id) updateSession((s) => ({ wishlist: s.wishlist.map((w) => (w.id === localId ? { ...w, id: saved.id! } : w)) }));
                    });
                  }}
                >
                  <Plus /> Add to wish list
                </GradientButton>
              </GlassCard>
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  );
}
