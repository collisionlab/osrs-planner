/**
 * The plugin's sailing layer as a routing release publishes it (osrs-tiles `docs/routing-layers.md`,
 * "Sailing"): the moorings, every stored leg between them, and the moorings nearest each patch of sea.
 * Points are tiles; the routing canvas's `pixel` puts a tile's centre at (x, y).
 */

export const BOAT_KINDS = ["raft", "skiff", "sloop"] as const;
export type BoatKind = typeof BOAT_KINDS[number];

export interface Mooring {
  /** Index in the plugin's moorings: legs and the nearby table name moorings by it. */
  id: number;
  name: string;
  /** Where the player boards and steps off. */
  land: [number, number, number];
  /** The boat's tile when moored; it docks and casts off anywhere within the manifest's docking range of it. */
  berth: [number, number, number];
  /** The boat kinds that fit. */
  vessels: BoatKind[];
  skills: Record<string, number>;
  quests: string[];
  varbits: string[];
  dock?: number;
  shipwright: boolean;
  /**
   * Per kind, every part fitted: which tiles of the docking box the boat can cast off from, `0` or `1` a row at a
   * time from the box's south-west corner. All `0` means it can't set out from here.
   */
  castOff: Record<BoatKind, string>;
  /** Per kind, how many moorings it has stored legs to. */
  legsTo: Record<BoatKind, number>;
}

/** A stored leg, as `sailing/legs/<from>.json` lists them. */
export interface Leg {
  kind: BoatKind;
  to: number;
  /** At the fastest hull speed; a slower boat takes its own time over the same line. */
  ticks: number;
  /** The restricted areas it crosses, a bit per area in the manifest's `areas` order. */
  areas: number;
  /** Ticks and turning, as the plugin weighs legs to pick the cheapest a boat's parts allow. */
  cost: number;
  heading: number;
  /** The boat's tile where it casts off, where it turns and where it ends, flat: x, y, x, y, ... */
  corners: number[];
  /** Each run: heading (0-15), slowed (0 or 1), ticks. */
  runs: [number, number, number][];
}

export interface LegsFile { from: number; legs: Leg[] }

export interface NearbyFile {
  patch: number;
  kinds: BoatKind[];
  /** Each patch with sea: its x and y over `patch`, then per kind the mooring ids quickest first. */
  patches: (number | number[])[][];
}

export const mooringsPath = "sailing/moorings.json";
export const nearbyPath = "sailing/nearby.json";
export const legsPath = (mooring: number) => `sailing/legs/${mooring}.json`;

/** The tiles a mooring's boat of `kind` can cast off from. */
export function castOffTiles(mooring: Mooring, kind: BoatKind, range: number): [number, number][] {
  const bits = mooring.castOff[kind] ?? "", side = 2 * range + 1, tiles: [number, number][] = [];
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === "1") tiles.push([mooring.berth[0] - range + i % side, mooring.berth[1] - range + Math.floor(i / side)]);
  }
  return tiles;
}

/** One kind's legs by the mooring they dock at, the cheapest first: one per set of parts that changes the path. */
export function legsByTarget(legs: Leg[], kind: BoatKind): Map<number, Leg[]> {
  const byTarget = new Map<number, Leg[]>();
  for (const leg of legs) {
    if (leg.kind !== kind) continue;
    const list = byTarget.get(leg.to) ?? [];
    list.push(leg);
    byTarget.set(leg.to, list);
  }
  for (const list of byTarget.values()) list.sort((a, b) => a.cost - b.cost);
  return byTarget;
}

/** The nearby table, indexed by patch. */
export class Nearby {
  private readonly byPatch = new Map<string, number[][]>();

  constructor(readonly file: NearbyFile) {
    for (const [px, py, ...ids] of file.patches) this.byPatch.set(`${px},${py}`, ids as number[][]);
  }

  /** The patch a tile is in, as inclusive tile bounds: x1, y1, x2, y2. */
  patchOf(x: number, y: number): [number, number, number, number] {
    const p = this.file.patch, px = Math.floor(x / p), py = Math.floor(y / p);
    return [px * p, py * p, px * p + p - 1, py * p + p - 1];
  }

  /** The moorings `kind` reaches quickest from a tile's patch, quickest first; empty off the sea. */
  at(x: number, y: number, kind: BoatKind): number[] {
    const p = this.file.patch, ids = this.byPatch.get(`${Math.floor(x / p)},${Math.floor(y / p)}`);
    return ids?.[this.file.kinds.indexOf(kind)] ?? [];
  }
}

/** What the routing canvas draws of the sailing layer. */
export interface SeaDrawing {
  /** Legs to draw; the selected target mooring's stand out. */
  legs?: Leg[];
  selectedTarget?: number;
  /** Tiles a boat can cast off from, outlined. */
  castOff?: [number, number][];
  /** A patch of sea (inclusive tile bounds) and lines from its centre to these berths, quickest first. */
  nearby?: { bounds: [number, number, number, number]; berths: [number, number][] };
}

export const SEA_COLOURS = { leg: "#6fc3ff", selected: "#ffd166", areas: "#ff9f43", castOff: "#36d6c3", nearby: "#ff7ad9" } as const;

type Box = { x1: number; y1: number; x2: number; y2: number };

/**
 * Over one placement's visible box: the legs (orange and dashed through a restricted area, the selected target's
 * on top in yellow), the cast-off tiles, and a patch's nearby moorings as numbered lines.
 */
export function drawSea(ctx: CanvasRenderingContext2D, sea: SeaDrawing, box: Box, resolution: number, pixel: (x: number, y: number) => number[]) {
  const tilePx = 32 / resolution;
  ctx.save();
  ctx.lineJoin = "round";
  const leg = (each: Leg, colour: string, width: number) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(each.areas ? [6, 4] : []);
    ctx.beginPath();
    for (let i = 0; i < each.corners.length; i += 2) {
      const [px, py] = pixel(each.corners[i], each.corners[i + 1]);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };
  for (const each of sea.legs ?? []) if (each.to !== sea.selectedTarget) leg(each, (each.areas ? SEA_COLOURS.areas : SEA_COLOURS.leg) + "aa", 1.5);
  for (const each of sea.legs ?? []) if (each.to === sea.selectedTarget) leg(each, SEA_COLOURS.selected, 3);
  ctx.setLineDash([]);
  if (sea.castOff && tilePx >= 2) {
    ctx.strokeStyle = SEA_COLOURS.castOff;
    ctx.lineWidth = 1;
    for (const [x, y] of sea.castOff) {
      if (x < box.x1 - 1 || x > box.x2 + 1 || y < box.y1 - 1 || y > box.y2 + 1) continue;
      const [ax, ay] = pixel(x - .5, y + .5), [bx, by] = pixel(x + .5, y - .5);
      ctx.strokeRect(Math.min(ax, bx) + 1, Math.min(ay, by) + 1, Math.abs(bx - ax) - 2, Math.abs(by - ay) - 2);
    }
  }
  if (sea.nearby) {
    const [x1, y1, x2, y2] = sea.nearby.bounds;
    const [ax, ay] = pixel(x1 - .5, y2 + .5), [bx, by] = pixel(x2 + .5, y1 - .5);
    ctx.strokeStyle = SEA_COLOURS.nearby;
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay));
    const [cx, cy] = pixel((x1 + x2) / 2, (y1 + y2) / 2);
    ctx.font = "bold 12px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    sea.nearby.berths.forEach(([x, y], i) => {
      const [px, py] = pixel(x, y);
      ctx.strokeStyle = SEA_COLOURS.nearby + (i === 0 ? "ff" : "99");
      ctx.lineWidth = i === 0 ? 2.5 : 1.5;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
      ctx.fillStyle = "#141914";
      ctx.fillRect(px - 8, py - 8, 16, 16);
      ctx.fillStyle = SEA_COLOURS.nearby;
      ctx.fillText(String(i + 1), px, py);
    });
  }
  ctx.restore();
}
