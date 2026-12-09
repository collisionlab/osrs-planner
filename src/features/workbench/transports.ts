import type { WorldPoint } from "../../domain/contracts";
import type { CollisionMap } from "../../map/insets/collision";
import type { FeatureOverlay, FeatureTone, MapFeature } from "../../map/insets/features";
import type { WorldBox } from "../../map/insets/projection";
import { readLayers } from "../../map/insets/LayerControl";

/**
 * The transport explorer's data, from the planner service (`shortestpath.workbench.TransportCatalog`):
 * the plugin's effective transports as its own loader builds them, each traced to the TSV rows it
 * came from, asked for a view at a time.
 */

export interface Revision { repository: string; rev: string }
export interface TypeCount { type: string; count: number; teleport: boolean }
export interface TransportMeta {
  plugin: Revision;
  tooling: Revision;
  total: number;
  viewLimit: number;
  types: TypeCount[];
}

export interface TransportSummary {
  id: string;
  type: string;
  file: string;
  /** Null for a teleport: it leaves from anywhere. */
  origin: WorldPoint | null;
  destination: WorldPoint;
  label: string;
  teleport: boolean;
  /** `row`: one TSV row; `paired`: an origin row with a destination row (a network); `teleport`. */
  construction: "row" | "paired" | "teleport";
  /** Where the row said it went, before the plugin moved it to the house's landing tile. */
  remappedFrom: WorldPoint | null;
  /** The network it joins (see `TransportNetwork`), if any (not from an older service). */
  network?: string | null;
}

/**
 * Stations joined by one type of transport, such as the fairy rings or a line of minecarts: drawn
 * as each station joined to `hub`, not to every other station.
 */
export interface TransportNetwork {
  id: string;
  type: string;
  name: string;
  hub: WorldPoint;
  /** A tile of each station, and its name (what transports arriving there call it; may be empty). */
  stations: { point: WorldPoint; name: string }[];
}

export interface TransportSource {
  /** `row`, or the `origin`/`destination` half of a pairing. */
  role: "row" | "origin" | "destination";
  file: string;
  line: number;
  section: string;
  /** The row's columns as written. */
  fields: Record<string, string>;
}

export interface TransportDetail extends TransportSummary {
  objectInfo: string | null;
  displayInfo: string | null;
  duration: number;
  consumable: boolean;
  maxWildernessLevel: number;
  requirements: { kind: string; name: string }[];
  varChecks: string[];
  sources: TransportSource[];
}

/** The transports with an end in view, listed when at most `viewLimit`, else only counted (`total`); and their networks. */
export interface TransportView { total: number; transports: TransportSummary[]; networks?: TransportNetwork[] }

/**
 * The coarsest map resolution (map units a screen pixel) transports are drawn at: a tile 4 pixels
 * wide. Further out a transport is a speck, and how many there are in an area says nothing.
 */
export const TRANSPORTS_MAX_RESOLUTION = 8;

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/workbench/v1/transports${path}`, { signal });
  if (!response.ok) {
    const message = await response.json().then(body => body?.error, () => undefined);
    throw new Error(message || `The transport service answered ${response.status}.`);
  }
  return response.json();
}

const typesQuery = (types?: string[]) => types ? `types=${encodeURIComponent(types.join(","))}` : "";
export const boxesQuery = (boxes: WorldBox[]) => boxes.map(box => [box.plane, box.x1, box.y1, box.x2, box.y2].join(",")).join(";");

export const loadMeta = (signal?: AbortSignal) => get<TransportMeta>("/meta", signal);
export const loadDetail = (id: string, signal?: AbortSignal) => get<TransportDetail>(`/${encodeURIComponent(id)}`, signal);
export const loadView = (boxes: WorldBox[], types: string[] | undefined, signal?: AbortSignal) =>
  get<TransportView>(`?view=${encodeURIComponent(boxesQuery(boxes))}${types ? `&${typesQuery(types)}` : ""}`, signal);
/** Every network: few enough (a dozen or so) to draw at any zoom. */
export const loadNetworks = (signal?: AbortSignal) => get<TransportNetwork[]>("/networks", signal);
export const searchTransports = (query: string, types: string[] | undefined, signal?: AbortSignal) =>
  get<TransportSummary[]>(`/search?q=${encodeURIComponent(query)}${types ? `&${typesQuery(types)}` : ""}`, signal);

/** Objects used where they stand; journeys between stations; teleports, from anywhere or from a fixed spot. */
const OBJECT_TYPES = new Set(["TRANSPORT", "AGILITY_SHORTCUT", "GRAPPLE_SHORTCUT"]);
const TELEPORT_TYPES = new Set(["TELEPORTATION_LEVER", "TELEPORTATION_PORTAL", "TELEPORTATION_PORTAL_POH", "TELEPORTATION_BOX",
  "TELEPORTATION_MINIGAME", "TELEPORTATION_SPELL", "TELEPORTATION_SPELL_HOME", "TELEPORTATION_ITEM", "WILDERNESS_OBELISK", "QUETZAL_WHISTLE"]);
export function toneOf(summary: { type: string; teleport: boolean }): FeatureTone {
  if (summary.teleport || TELEPORT_TYPES.has(summary.type)) return "teleport";
  return OBJECT_TYPES.has(summary.type) ? "object" : "journey";
}
export const toneOfType = (type: TypeCount) => toneOf({ type: type.type, teleport: type.teleport });

/** `AGILITY_SHORTCUT` → `Agility shortcut`. */
export const typeName = (type: string) => type.charAt(0) + type.slice(1).toLowerCase().replace(/_/g, " ");

const inBox = (point: WorldPoint, box: WorldBox) => point.plane === box.plane && point.x >= box.x1 && point.x <= box.x2 && point.y >= box.y1 && point.y <= box.y2;

/** Neighbouring tiles on one plane, side by side (not diagonal): a hop across the edge between them. */
const hop = (from: WorldPoint, to: WorldPoint) => from.plane === to.plane && Math.abs(from.x - to.x) + Math.abs(from.y - to.y) === 1;

/**
 * A transport's features: its tiles, and the edge between them, or a teleport's landing alone (no
 * origin is made up). Given the boxes in view, an edge leaving the view isn't drawn (a fairy ring
 * would otherwise cross the map to every other ring), nor an end outside it. A hop between
 * neighbouring tiles (a door) is one bar over their shared edge, unless it is `whole` (selected).
 */
const where = (point: WorldPoint | null) => point ? `${point.x} ${point.y} ${point.plane}` : "anywhere";
/** What hovering a transport shows: its name, and where it goes from and to. */
export const transportTitle = (summary: TransportSummary) =>
  `${summary.label || typeName(summary.type)}\n${where(summary.origin)} → ${where(summary.destination)}`;

export function transportFeatures(summary: TransportSummary, inView?: WorldBox[], whole = false): MapFeature[] {
  const tone = toneOf(summary), key = summary.id, title = transportTitle(summary);
  const shown = (point: WorldPoint) => !inView || inView.some(box => inBox(point, box));
  if (!whole && summary.origin && hop(summary.origin, summary.destination))
    return shown(summary.origin) && shown(summary.destination) ? [{ kind: "edge", key, from: summary.origin, to: summary.destination, tone, hop: true, title }] : [];
  const features: MapFeature[] = [];
  if (summary.origin && shown(summary.origin) && shown(summary.destination)) features.push({ kind: "edge", key, from: summary.origin, to: summary.destination, tone, title });
  if (summary.origin && shown(summary.origin)) features.push({ kind: "point", key, point: summary.origin, tone, role: "origin", title });
  if (shown(summary.destination)) features.push({ kind: "point", key, point: summary.destination, tone, role: "destination", title });
  return features;
}

const tileKey = (point: WorldPoint) => `${point.x},${point.y},${point.plane}`;
/** A network's features' key: its hub and spokes select it. */
export const networkKey = (id: string) => `network:${id}`;
/** A network station's tiles' key, which selects the tile. */
export const stationKey = (point: WorldPoint) => `station:${tileKey(point)}`;
export function stationOf(key: string): WorldPoint | undefined {
  const match = /^station:(\d+),(\d+),(\d)$/.exec(key);
  return match ? { x: Number(match[1]), y: Number(match[2]), plane: Number(match[3]) } : undefined;
}

/**
 * The overlay for a view: each listed transport (what of it is in view), plus the whole selected
 * transport (whether or not it is in view), which the map lays out and draws collision around.
 * A network's transports are their tiles, each drawn once, and each station in view has a spoke to
 * the network's hub, wherever that is; `network` is a selected network. The networks drawn are
 * `hubs.networks` (every one shown, at any zoom, its stations in `hubs.inView`), else the view's.
 * Zoomed out, where tiles are specks, a station is a small node.
 */
export function viewOverlay(view: TransportView | undefined, selected: TransportSummary | undefined, collision?: CollisionMap,
  inView?: WorldBox[], network?: string, hubs?: { networks: TransportNetwork[]; inView?: WorldBox[] }): FeatureOverlay {
  const features: MapFeature[] = [];
  const shown = (point: WorldPoint) => !inView || inView.some(box => inBox(point, box));
  const nearHub = (point: WorldPoint) => { const boxes = hubs ? hubs.inView : inView; return !boxes || boxes.some(box => inBox(point, box)); };
  // Every network known draws its transports as tiles; those in `hubs` (else the view's) get spokes and a hub.
  const networks = new Map([...view?.networks || [], ...hubs?.networks || []].map(each => [each.id, each]));
  const withHubs = hubs ? hubs.networks : view?.networks || [];
  const tiles = new Set<string>();
  for (const summary of view?.transports || []) {
    if (summary.id === selected?.id) continue;
    if (!summary.network || !networks.has(summary.network)) { features.push(...transportFeatures(summary, inView)); continue; }
    const tone = toneOf(summary), network = networks.get(summary.network)!;
    for (const [point, role] of [[summary.origin, "origin"], [summary.destination, "destination"]] as const) {
      if (!point || !shown(point) || tiles.has(`${role}/${tileKey(point)}`)) continue;
      tiles.add(`${role}/${tileKey(point)}`);
      const station = network.stations.find(each => each.point.plane === point.plane && Math.abs(each.point.x - point.x) <= 12 && Math.abs(each.point.y - point.y) <= 12);
      const title = `${network.name}${station?.name ? `: ${station.name}` : ""}\n${role === "origin" ? "leave from" : "arrive at"} ${where(point)}`;
      features.push({ kind: "point", key: stationKey(point), point, tone, role, title });
    }
  }
  const spokes: MapFeature[] = [], nodes: MapFeature[] = [];
  for (const each of withHubs) {
    const key = networkKey(each.id), tone = toneOf({ type: each.type, teleport: false });
    const title = `${each.name}: ${each.stations.length} stations`;
    for (const { point: station, name } of each.stations.filter(station => nearHub(station.point))) {
      spokes.push({ kind: "edge", key, from: station, to: each.hub, tone, spoke: true, title });
      nodes.push({ kind: "hub", key: stationKey(station), point: station, tone, label: "", station: true, title: `${each.name}${name ? `: ${name}` : ""}` });
    }
    nodes.push({ kind: "hub", key, point: each.hub, tone, label: each.name, title });
  }
  const anchors = selected ? transportFeatures(selected, undefined, true) : [];
  // Spokes under the tiles, hubs over them, and the selection last, over the rest.
  return { features: [...spokes, ...features, ...nodes, ...anchors], anchors, selected: selected?.id ?? (network && networkKey(network)), collision };
}

/** Every workbench map's layers, in the order the layer control lists them. */
export const WORKBENCH_LAYERS = ["transports", "networks", "banks", "collision", "components", "separators", "unreachable",
  "sea-areas", "boat-reach", "sea-wide", "moorings", "sea-nearby"];

/** Which layers are on and which transport types they show; undefined is the page's default. */
export interface LayerSettings {
  layers?: string[];
  /** Undefined for every type. */
  types?: string[];
}

/** The URL's `layers` and `types`, as every workbench page keeps them. */
export function readLayerSettings(params: URLSearchParams): LayerSettings {
  const settings: LayerSettings = {};
  const layers = params.get("layers"), types = params.get("types");
  if (layers !== null) settings.layers = layers.split(",").filter(id => WORKBENCH_LAYERS.includes(id));
  if (types !== null) settings.types = types.split(",").filter(type => /^[A-Z_]+$/.test(type));
  return settings;
}

export function writeLayerSettings(params: URLSearchParams, settings: LayerSettings) {
  const next = new URLSearchParams(params);
  for (const [name, value] of [["layers", settings.layers], ["types", settings.types]] as const) {
    if (value) next.set(name, value.join(",")); else next.delete(name);
  }
  return next;
}

/** What the page's URL holds: the selected transport, where the map is, the types and layers shown and a search. */
export interface ExplorerState {
  selected?: string;
  at?: { point: WorldPoint; zoom: number };
  /** Undefined for every type. */
  types?: string[];
  query?: string;
  /** Undefined for the transports alone. */
  layers?: string[];
}

/** Transports by family, as they are coloured: objects used where they stand, journeys, teleports. */
export const FAMILIES: { tone: FeatureTone; label: string }[] = [
  { tone: "object", label: "Objects and shortcuts" }, { tone: "journey", label: "Journeys and networks" }, { tone: "teleport", label: "Teleports" }];

const POINT = /^(\d{1,5}),(\d{1,5}),([0-3])$/;
export function readState(search: string): ExplorerState {
  const params = new URLSearchParams(search);
  const state: ExplorerState = {};
  const selected = params.get("t");
  if (selected && /^[0-9a-f]{12}(-\d{1,4})?$/.test(selected)) state.selected = selected;
  const at = POINT.exec(params.get("at") || ""), zoom = Number(params.get("z"));
  if (at) state.at = { point: { x: Number(at[1]), y: Number(at[2]), plane: Number(at[3]) }, zoom: zoom >= 4 && zoom <= 11 ? zoom : 8 };
  const types = params.get("types");
  if (types !== null) state.types = types.split(",").filter(type => /^[A-Z_]+$/.test(type));
  const query = params.get("q");
  if (query) state.query = query;
  const layers = readLayers(params, WORKBENCH_LAYERS);
  if (layers) state.layers = layers;
  return state;
}

export function writeState(state: ExplorerState): string {
  const params = new URLSearchParams();
  if (state.selected) params.set("t", state.selected);
  if (state.at) { params.set("at", `${state.at.point.x},${state.at.point.y},${state.at.point.plane}`); params.set("z", String(state.at.zoom)); }
  if (state.types) params.set("types", state.types.join(","));
  if (state.query) params.set("q", state.query);
  if (state.layers) params.set("layers", state.layers.join(","));
  const text = params.toString().replace(/%2C/g, ",");
  return text ? `?${text}` : "";
}

/** A typed tile (`3222 3218 0`, `3222,3218,0`, or without a plane), or nothing. */
export function parseTile(text: string): WorldPoint | undefined {
  const match = /^\s*(\d{1,5})[\s,]+(\d{1,5})(?:[\s,]+([0-3]))?\s*$/.exec(text);
  return match ? { x: Number(match[1]), y: Number(match[2]), plane: Number(match[3] ?? 0) } : undefined;
}

/** The source row on GitHub, at the plugin commit the data came from (or its default branch if unknown). */
export function sourceUrl(plugin: Revision, source: TransportSource) {
  const rev = /^[0-9a-f]{40}$/.test(plugin.rev) ? plugin.rev : "master";
  return `https://github.com/${plugin.repository}/blob/${rev}/${source.file}#L${source.line}`;
}
