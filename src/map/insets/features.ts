import type { WorldPoint } from "../../domain/contracts";
import type { CollisionMap } from "./collision";
import type { InsetEntrance } from "./assets";
import type { RegionLink } from "./layout";
import type { RoutingData, RoutingOverlay } from "./routing";

/**
 * What a tool draws over the inset map besides a route: a small set of geographical features, each
 * belonging to a selectable item by `key` (a review row, a transport). A route stays a route; these
 * are not one, so they never pretend to be.
 */
export type FeatureTone =
  /** A transport row a pull request adds, removes or edits. */
  | "added" | "removed" | "changed"
  /** A transport by what it is: an object used where it stands, a journey, or a teleport. */
  | "object" | "journey" | "teleport"
  /** A bank's tile. */
  | "bank"
  /** Inset investigation: an area's own regions, a link a diagnostic suggests, a doubtful transport end,
   * a walking component, an evidence coordinate, an area's way in, and a link being drafted by hand. */
  | "area" | "candidate" | "suspect" | "component" | "evidence" | "entrance" | "draft"
  /** Benchmark coverage: where cases start, where they end, and the line between. */
  | "start" | "target" | "coverage"
  /** A sailing mooring: its land tile, its berth and the water a boat docks from. */
  | "mooring";

/** Each feature's `title`, where it has one, is what the map shows on hovering it. */
export type MapFeature =
  /**
   * From one tile to another, with an arrowhead at `to`; dashed for a removed row. A `hop` joins two
   * neighbouring tiles (a door) and is drawn as a bar across the edge between them, without its tiles.
   * A `spoke` joins a station to its network's hub: a light line without an arrowhead.
   */
  | { kind: "edge"; key: string; from: WorldPoint; to: WorldPoint; tone: FeatureTone; dashed?: boolean; hop?: boolean; spoke?: boolean; title?: string }
  /**
   * A network's hub, where its stations' spokes meet: a labelled node, not a tile. A `station` node
   * marks one of its stations when zoomed out too far to see the station's tiles.
   */
  | { kind: "hub"; key: string; point: WorldPoint; tone: FeatureTone; label: string; title?: string; station?: boolean }
  /** A tile: an origin is outlined, a destination filled. */
  | { kind: "point"; key: string; point: WorldPoint; tone: FeatureTone; role: "origin" | "destination"; dashed?: boolean; title?: string }
  /** A rectangle of tiles (inclusive), labelled; `key` selects it like any feature. */
  | { kind: "region"; key: string; plane: number; bounds: [number, number, number, number]; tone: FeatureTone; label?: string; dashed?: boolean }
  /**
   * An inset region's exact terrain (its mask in the inset catalogue), tinted and outlined; drawn only
   * where the region is shown, and never hit by clicks, which fall through to the terrain under them.
   */
  | { kind: "mask"; key: string; regionId: string; tone: FeatureTone; strong?: boolean };

/**
 * An inset region a tool shows whether or not a feature is in it: beside `entrance` (as the planner
 * shows an area), or without one where the region really is, joined to nothing, because placing it
 * anywhere else would claim a way in nobody knows.
 */
export interface OverlayRegion {
  regionId: string;
  entrance?: InsetEntrance;
  /** Beside the others rather than in place: another floor of tiles already shown, which would cover them. Joined to nothing. */
  aside?: boolean;
}

export interface FeatureOverlay {
  /** The production routing layers, drawn under the features. */
  routing?: RoutingOverlay;
  features: MapFeature[];
  /**
   * The features this view is about: their areas are laid out as insets (an edge into an area puts it
   * beside its entrance), the view opens on them, and collision is drawn around their tiles. Other
   * features are drawn only where their tiles already are on the map.
   */
  anchors: MapFeature[];
  selected?: string;
  /** The pathfinder's collision, drawn around the anchors' tiles when zoomed in far enough to see single tiles. */
  collision?: CollisionMap;
  /** Draw the collision everywhere in view rather than around the anchors alone. */
  collisionEverywhere?: boolean;
  /** A routing release whose blocked-ground pyramid draws the collision zoomed out. */
  collisionTiles?: RoutingData;
  /** Names for the areas these points are in, where the inset release hasn't named them. */
  names?: { point: WorldPoint; name: string }[];
  /** Inset regions to lay out besides those the anchors reach. */
  regions?: OverlayRegion[];
}

export function featurePoints(feature: MapFeature): WorldPoint[] {
  if (feature.kind === "edge") return [feature.from, feature.to];
  if (feature.kind === "point" || feature.kind === "hub") return [feature.point];
  // A mask's tiles are the catalogue's; it places nothing and fits nothing by itself.
  if (feature.kind === "mask") return [];
  const [x1, y1, x2, y2] = feature.bounds;
  return [{ x: x1, y: y1, plane: feature.plane }, { x: x2, y: y2, plane: feature.plane }];
}

/** The features of one item. */
export const featuresOf = (features: MapFeature[], key?: string) => key === undefined ? [] : features.filter(feature => feature.key === key);

/** The items hit, each once, in drawing order (topmost last becomes first). */
export function keysHit(hits: { key?: string }[]): string[] {
  return [...new Set(hits.map(hit => hit.key).filter((key): key is string => !!key))];
}

/** Edges between two areas, as crossings that place one area beside the other. */
export function edgeLinks(features: MapFeature[], classify: (point: WorldPoint) => string): RegionLink[] {
  return features.flatMap(feature => {
    if (feature.kind !== "edge") return [];
    const fromRegion = classify(feature.from), toRegion = classify(feature.to);
    return fromRegion === toRegion ? [] : [{ fromRegion, toRegion, source: { kind: "transport", from: feature.from, to: feature.to } }];
  });
}

/** A stable description of the anchors' tiles, to tell whether a new overlay is about something else. */
export const anchorsKey = (overlay?: FeatureOverlay) => overlay ? JSON.stringify(overlay.anchors.map(featurePoints)) : "";

/**
 * What the insets are laid out from: the areas the anchors reach beyond the ground floor of the
 * surface, the crossings into them, and the names given to areas. Anchors that move within those areas only need redrawing.
 */
export function layoutKey(overlay: FeatureOverlay | undefined, classify: (point: WorldPoint) => string) {
  if (!overlay) return "";
  // Anchors in regions the overlay lays out anyway change nothing.
  const listed = new Set((overlay.regions || []).map(region => region.regionId));
  const areas = new Set(overlay.anchors.flatMap(featurePoints).map(point => {
    const region = classify(point);
    return (region === "main-world" && point.plane === 0) || listed.has(region) ? "" : `${region}/${point.plane}`;
  }).filter(Boolean));
  // An area is placed beside the crossing that enters it, so a different crossing lays out again.
  const crossings = edgeLinks(overlay.anchors, classify).map(link => featurePoints({ kind: "edge", key: "", from: link.source.from, to: link.source.to, tone: "object" }));
  return JSON.stringify([[...areas].sort(), crossings, overlay.names || [], overlay.regions || []]);
}
