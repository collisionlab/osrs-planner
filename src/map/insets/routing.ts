import type { WorldPoint } from "../../domain/contracts";
import type { SeaDrawing } from "./sea";

/**
 * The production routing graph as osrs-tiles publishes it (`docs/routing-layers.md` there): which
 * production component owns each search tile, whether walkable terrain is structurally reachable, and
 * the synthetic crossings between components, and the components as a tile pyramid. Pinned in `tiles.json.routingLayers`; every file is
 * checked against the manifest before use.
 */

export interface RoutingPin {
  version: string;
  tileVersion: string;
  pluginRevision: string;
  collisionContentSha256: string;
  transportSha256: string;
  separatorSha256: string;
}

export interface RoutingManifest {
  schemaVersion: 3;
  version: string;
  tileVersion: string;
  plugin: { repository: string; revision: string };
  collisionContentSha256: string;
  transportSha256: string;
  separatorSha256: string;
  componentCount: number;
  effectiveCrossingCount: number;
  searchTileCount: number;
  structurallyUnreachableTileCount: number;
  /** Unreachable natural components too large to be places (the seas), left out of the mask. */
  expanses: { minimumTiles: number; tileCount: number };
  /** Component colours as hex RGB, which components.json's `colour` indexes and components/ draws. */
  componentPalette: string[];
  /** The plugin's sailing layer (`sea-areas/`, `boat-reach/`, `sea-wide/`, `sailing/`); only in releases of a plugin with one. */
  sailing?: SailingManifest;
  files: Record<string, string>;
}

/** A pyramid's classes and their colours as hex RGB, in the same order. */
export interface PyramidClasses { classes: string[]; palette: string[] }

export interface SailingManifest {
  moorings: number;
  /** How far from its berth a boat may be along each axis to dock or cast off, in tiles. */
  dockingRange: number;
  /** The side of a patch of sea in `sailing/nearby.json`, in tiles. */
  patch: number;
  /** The fingerprint of what the plugin's sailing layer was built from. */
  inputs?: string;
  /** Each boat kind's stored leg count. */
  legs: Record<string, number>;
  /** The restricted areas in the plugin's order: a leg's `areas` bit i is areas[i]. */
  areas: string[];
  /** `open`, then the restricted areas. */
  seaAreas: PyramidClasses;
  /** Class i is the set of kinds with bit set i (raft 1, skiff 2, sloop 4); `none` for sea no kind can be on. */
  boatReach: PyramidClasses;
  /** The kinds each sea tile is wide for (no hull check on a move over it), classed like boatReach. */
  seaWide: PyramidClasses;
}

export interface RoutingComponent {
  id: number;
  plane: number;
  tileCount: number;
  /** x0, y0, x1, y1, the maxima exclusive. */
  bounds: [number, number, number, number];
  representative: [number, number, number];
  separatorCrossings: number;
  neighbours: number[];
  /** Its index in the manifest's componentPalette. */
  colour: number;
}

/** A walking area nothing reaches: a structurally unreachable natural component that isn't an expanse. */
export interface UnreachedArea {
  plane: number;
  tiles: number;
  /** x0, y0, x1, y1, the maxima exclusive. */
  bounds: [number, number, number, number];
  /** One of its tiles. */
  representative: [number, number, number];
}

export interface RoutingCrossing {
  /** Stable within the manifest's version; never a gameplay transport. */
  id: number;
  from: [number, number, number];
  to: [number, number, number];
  cost: number;
  fromComponent?: number;
  toComponent?: number;
}

/** Tile classifications in a square file. */
export const NON_WALKABLE = 0, REACHABLE = 1, UNREACHABLE = 2, EXPANSE = 3;

export interface RoutingSquare {
  /** Production component per tile, -1 where the tile isn't in the search graph. */
  owners: Int32Array;
  status: Uint8Array;
  /** Two bits per side, N/E/S/W from the low bits: 1 the search graph's exterior, 2 another component. */
  boundaries: Uint8Array;
  /** Tiles in the tile's natural walking component; 0 for non-walkable tiles. */
  naturalSizes: Uint32Array;
  crossings: number[];
  edges: RoutingCrossing[];
}

export interface RoutingOptions {
  components: boolean;
  separators: boolean;
  unreachable: boolean;
  /** Unreachable fragments smaller than this many tiles aren't drawn. */
  minimumSize: number;
  selectedComponent?: number;
  selectedCrossing?: RoutingCrossing;
  /** The sea by area, which boat kinds fit each sea tile, and which it is wide for (releases with sailing). */
  seaAreas?: boolean;
  boatReach?: boolean;
  seaWide?: boolean;
  /** Legs, cast-off tiles and nearby moorings. */
  sea?: SeaDrawing;
}

export interface RoutingOverlay { data: RoutingData; options: RoutingOptions }

const MAGIC = 0x314c5452; // "RTL1"
const CONCURRENT_FETCHES = 16;
const CACHED_SQUARES = 256;
const CACHED_TILES = 192;

/**
 * The component pyramid's layout, the styles' own (osrs-tiles docs/tiles.md): 256 px tiles, rows from
 * the south, tile (c, r) at zoom 8 map square (15 + c, 19 + r), zooms 3–7 each half the one above.
 */
export const COMPONENT_ZOOMS = { min: 3, native: 8 } as const;
export const TILE_ORIGIN = { x: 15, y: 19 } as const;
export const componentTilePath = (plane: number, z: number, c: number, r: number) => `components/${plane ? `p${plane}/` : ""}${z}/${c}/${r}.png`;
/** Blocked ground's pyramid, in the same layout (not in releases before it). */
export const blockedTilePath = (plane: number, z: number, c: number, r: number) => `blocked/${plane ? `p${plane}/` : ""}${z}/${c}/${r}.png`;
/** The sea by area, and which boat kinds fit each sea tile, in the same layout (only in releases with sailing). */
export const seaAreaTilePath = (plane: number, z: number, c: number, r: number) => `sea-areas/${plane ? `p${plane}/` : ""}${z}/${c}/${r}.png`;
export const boatReachTilePath = (plane: number, z: number, c: number, r: number) => `boat-reach/${plane ? `p${plane}/` : ""}${z}/${c}/${r}.png`;
export const seaWideTilePath = (plane: number, z: number, c: number, r: number) => `sea-wide/${plane ? `p${plane}/` : ""}${z}/${c}/${r}.png`;

export const squarePath = ({ x, y, plane }: WorldPoint) => `p${plane}/${x >> 6}/${y >> 6}.bin`;
export const localTile = ({ x, y }: WorldPoint) => (y & 63) * 64 + (x & 63);

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
const sha256 = async (bytes: BufferSource) => hex(await crypto.subtle.digest("SHA-256", bytes));

/** An RTL1 square: little-endian, a palette of production ids, tile rows from south to north. */
export function decodeRouting(bytes: ArrayBuffer): RoutingSquare {
  const data = new DataView(bytes);
  if (bytes.byteLength < 16 || data.getUint32(0, true) !== MAGIC || data.getUint32(12, true) !== 4096) {
    throw new Error("Invalid routing square header");
  }
  const count = data.getUint32(4, true), crossingCount = data.getUint32(8, true);
  if (count > 4096 || bytes.byteLength !== 16 + count * 4 + 4096 * 8 + crossingCount * 4) throw new Error("Invalid routing square length");
  const palette = Array.from({ length: count }, (_, i) => data.getInt32(16 + i * 4, true));
  if (palette.some((id, i) => id < 0 || (i > 0 && id <= palette[i - 1]))) throw new Error("Invalid production component palette");

  const owners = new Int32Array(4096), status = new Uint8Array(4096), boundaries = new Uint8Array(4096), naturalSizes = new Uint32Array(4096);
  let offset = 16 + count * 4;
  for (let i = 0; i < 4096; i++, offset += 8) {
    const ref = data.getUint16(offset, true);
    status[i] = data.getUint8(offset + 2);
    boundaries[i] = data.getUint8(offset + 3);
    naturalSizes[i] = data.getUint32(offset + 4, true);
    const owned = ref > 0;
    if (ref > count || status[i] > EXPANSE || (owned && status[i] !== REACHABLE) || (status[i] === NON_WALKABLE) !== (naturalSizes[i] === 0)) {
      throw new Error("Invalid routing tile classification");
    }
    for (let side = 0; side < 4; side++) if (((boundaries[i] >> (side * 2)) & 3) === 3) throw new Error("Invalid boundary kind");
    owners[i] = owned ? palette[ref - 1] : -1;
  }
  const crossings = Array.from({ length: crossingCount }, (_, i) => data.getUint32(offset + i * 4, true));
  return { owners, status, boundaries, naturalSizes, crossings, edges: [] };
}

const FILE_PATH = /^(components\.json|crossings\.json|unreachable\.json|p[0-3]\/\d+\/\d+\.(bin|crossings\.json)|(components|blocked|sea-areas|boat-reach|sea-wide)\/(p[1-3]\/)?[3-8]\/\d+\/\d+\.png|sailing\/(moorings|nearby|legs\/\d+)\.json)$/;

/** The manifest must be the one the pin names, for the pinned tiles, plugin and inputs. */
export function validateRoutingManifest(manifest: RoutingManifest, pin: RoutingPin, tileVersion: string) {
  const matches = manifest.schemaVersion === 3 && manifest.version === pin.version
    && pin.tileVersion === tileVersion && manifest.tileVersion === tileVersion
    && manifest.plugin?.repository === "Skretzo/shortest-path" && manifest.plugin.revision === pin.pluginRevision
    && manifest.collisionContentSha256 === pin.collisionContentSha256
    && manifest.transportSha256 === pin.transportSha256
    && manifest.separatorSha256 === pin.separatorSha256;
  if (!matches) throw new Error("Routing layers do not match the pinned collision, transports, separators or plugin revision");
  if (!manifest.files?.["components.json"]) throw new Error("Incomplete routing manifest");
  for (const [path, hash] of Object.entries(manifest.files)) {
    if (!FILE_PATH.test(path) || !/^[a-f0-9]{64}$/.test(hash)) throw new Error("Invalid routing file index");
  }
}

function crossingsMatch(square: RoutingSquare) {
  return square.edges.length === square.crossings.length && square.edges.every((edge, i) => edge.id === square.crossings[i]
    && edge.from.length === 3 && edge.to.length === 3 && edge.from[2] === edge.to[2] && edge.cost >= 0
    && Math.max(Math.abs(edge.from[0] - edge.to[0]), Math.abs(edge.from[1] - edge.to[1])) === 1);
}

/**
 * The squares of one verified release, fetched on demand and shared by every placement of an inset:
 * at most CONCURRENT_FETCHES at once, the CACHED_SQUARES most recently used kept. A failed fetch stays an
 * error; it never reads as missing collision or unreachable terrain.
 */
export class RoutingData {
  private readonly squares = new Map<string, RoutingSquare>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly failed = new Set<string>();
  private readonly waiting: (() => void)[] = [];
  private readonly listeners = new Set<() => void>();
  private active = 0;
  private components?: Promise<Map<number, RoutingComponent>>;
  private readonly documents = new Map<string, Promise<unknown>>();
  private readonly tiles = new Map<string, ImageBitmap>();
  error?: string;

  constructor(readonly base: string, readonly manifest: RoutingManifest) {}

  static async load(base: string, pin: RoutingPin, tileVersion: string, signal?: AbortSignal) {
    const response = await fetch(`${base}/manifest.json`, { signal });
    if (!response.ok) throw new Error(`Routing manifest: ${response.status}`);
    const manifest = await response.json() as RoutingManifest;
    validateRoutingManifest(manifest, pin, tileVersion);
    // The version is the content address of the rest of the manifest.
    const { version, ...content } = manifest;
    if ((await sha256(new TextEncoder().encode(JSON.stringify(content)))).slice(0, 24) !== version) {
      throw new Error("Routing manifest content address mismatch");
    }
    return new RoutingData(base, manifest);
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** For tests: a square as if it had been fetched. */
  put(path: string, square: RoutingSquare) { this.squares.set(path, square); }

  /** A loaded square, now the most recently used. */
  get(path: string) {
    const square = this.squares.get(path);
    if (square) {
      this.squares.delete(path);
      this.squares.set(path, square);
    }
    return square;
  }

  loadSquare(path: string): Promise<void> {
    if (this.squares.has(path) || this.failed.has(path) || !this.manifest.files[path]) return Promise.resolve();
    const existing = this.pending.get(path);
    if (existing) return existing;
    const task = this.queued(path, async () => {
      const square = decodeRouting(await this.file(path));
      if (square.crossings.length) {
        square.edges = JSON.parse(new TextDecoder().decode(await this.file(path.replace(".bin", ".crossings.json")))) as RoutingCrossing[];
        if (!crossingsMatch(square)) throw new Error("Invalid separator records");
      }
      this.squares.set(path, square);
      while (this.squares.size > CACHED_SQUARES) this.squares.delete(this.squares.keys().next().value!);
    });
    return task;
  }

  /**
   * A component tile, checked like every file, once it has arrived: undefined until then, and for a
   * tile the release doesn't have (no search tile there). The first call asks for it, unless `peek`.
   */
  tile(path: string, peek = false): ImageBitmap | undefined {
    const tile = this.tiles.get(path);
    if (tile) {
      this.tiles.delete(path);
      this.tiles.set(path, tile);
      return tile;
    }
    if (!peek && !this.failed.has(path) && !this.pending.has(path) && this.manifest.files[path]) {
      void this.queued(path, async () => {
        const bytes = await this.file(path);
        const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        this.tiles.set(path, bitmap);
        while (this.tiles.size > CACHED_TILES) {
          const [oldest, image] = this.tiles.entries().next().value!;
          this.tiles.delete(oldest);
          image.close();
        }
      });
    }
    return undefined;
  }

  /** Runs a fetch with at most CONCURRENT_FETCHES at once; a failure is kept as the release's error. */
  private queued(path: string, work: () => Promise<void>): Promise<void> {
    const task = (async () => {
      if (this.active >= CONCURRENT_FETCHES) await new Promise<void>(resolve => this.waiting.push(resolve));
      else this.active++;
      await work();
    })().catch(error => {
      this.failed.add(path);
      this.error = String(error);
    }).finally(() => {
      this.pending.delete(path);
      // Hand the slot straight to a waiting fetch, or free it.
      const next = this.waiting.shift();
      if (next) next();
      else this.active--;
      this.listeners.forEach(listener => listener());
    });
    this.pending.set(path, task);
    return task;
  }

  async component(id: number) {
    this.components ??= this.file("components.json")
      .then(bytes => new Map((JSON.parse(new TextDecoder().decode(bytes)) as RoutingComponent[]).map(component => [component.id, component])));
    return (await this.components).get(id);
  }

  /** The areas nothing reaches, or undefined for a release from before they were published. */
  async unreached(): Promise<UnreachedArea[] | undefined> {
    if (!this.manifest.files["unreachable.json"]) return undefined;
    return JSON.parse(new TextDecoder().decode(await this.file("unreachable.json"))) as UnreachedArea[];
  }

  /** A JSON file of the release, checked like every file, fetched once. */
  json<T>(path: string): Promise<T> {
    let document = this.documents.get(path);
    if (!document) {
      document = this.file(path).then(bytes => JSON.parse(new TextDecoder().decode(bytes)));
      // A failed fetch can be asked for again.
      document.catch(() => this.documents.delete(path));
      this.documents.set(path, document);
    }
    return document as Promise<T>;
  }

  /** What the release says about a tile, each case said separately. */
  inspect(point: WorldPoint): { status: string; component?: number } {
    const path = squarePath(point), square = this.get(path), i = localTile(point);
    if (!this.manifest.files[path]) return { status: "Missing collision data" };
    if (!square) return { status: this.error || "Loading routing tile…" };
    const component = square.owners[i] >= 0 ? square.owners[i] : undefined;
    switch (square.status[i]) {
      case NON_WALKABLE: return { status: "Non-walkable terrain" };
      case UNREACHABLE: return { status: "Structurally unreachable walking terrain · outside the retained production search graph" };
      case EXPANSE: return { status: `Open expanse (${square.naturalSizes[i].toLocaleString()} tiles, a sea): walkable in collision, not counted as unreachable` };
      default: return component === undefined
        ? { status: "Reachable walking terrain · outside the retained production search graph" }
        : { status: "Retained production search tile", component };
    }
  }

  private async file(path: string) {
    const response = await fetch(`${this.base}/${path}`);
    if (!response.ok) throw new Error(`Routing ${path}: ${response.status}`);
    const bytes = await response.arrayBuffer();
    if (await sha256(bytes) !== this.manifest.files[path]) throw new Error(`Routing checksum mismatch: ${path}`);
    return bytes;
  }
}

/** Whether a tile is drawn in the unreachable mask: unreachable, and in a fragment at least `minimumSize` tiles. */
export function visibleNegative(square: RoutingSquare, index: number, minimumSize: number) {
  return square.status[index] === UNREACHABLE && square.naturalSizes[index] >= minimumSize;
}

