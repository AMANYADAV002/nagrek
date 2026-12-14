import type { LiveSample } from "@/lib/map/live-position";
import type { LngLat } from "@/lib/map/measure";

export type LiveEvent = { ok: true; sample: LiveSample } | { ok: false; code: number; message: string };

export type DrawnRoute = {
  geometry: LngLat[];
  selected: boolean;
};

/** Commands the map canvas understands. The panels do not touch MapLibre directly. */
export type MapTools = {
  flyTo: (center: LngLat, zoom?: number) => void;
  setUserLocation: (center: LngLat, heading?: number | null, follow?: boolean) => void;
  setDestination: (center: LngLat, title: string) => void;
  showRoutes: (routes: DrawnRoute[], options?: { fit?: boolean }) => void;
  showPlaces: (places: { longitude: number; latitude: number; name: string; partner?: boolean }[]) => void;
  clearRoutes: () => void;
  getCenter: () => LngLat;
  setPickHandler: (handler: ((longitude: number, latitude: number) => void) | null) => void;
  setDestinationGesture: (handler: ((longitude: number, latitude: number) => void) | null) => void;
  setPlaceGesture: (handler: ((place: { longitude: number; latitude: number; name: string; partner: boolean }) => void) | null) => void;
  setFollowListener: (handler: ((locked: boolean) => void) | null) => void;
  lockFollow: () => void;
  beginLiveLocation: () => void;
  holdLive: (held: boolean) => void;
  setNavigationFollow: (enabled: boolean) => void;
  addLiveListener: (handler: (event: LiveEvent) => void) => () => void;
  setTerrain: (enabled: boolean) => boolean;
  setBuildings: (visible: boolean) => boolean;
  toggleFullscreen: () => void;
};
