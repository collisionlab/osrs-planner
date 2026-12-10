/**
 * The plugin's sailing layer as a routing release publishes it (osrs-tiles `docs/routing-layers.md`,
 * "Sailing"): the moorings and every stored leg between them.
 * Points are tiles; the routing canvas's `pixel` puts a tile's centre at (x, y).
 */

export const BOAT_KINDS = ["raft", "skiff", "sloop"] as const;
export type BoatKind = typeof BOAT_KINDS[number];

export interface Mooring {
  /** Index in the plugin's moorings: legs name moorings by it. */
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

export const mooringsPath = "sailing/moorings.json";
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

/** What the routing canvas draws of the sailing layer. */
export interface SeaDrawing {
  /** Legs to draw; the selected target mooring's stand out. */
  legs?: Leg[];
  selectedTarget?: number;
  /** Tiles a boat can cast off from, outlined. */
  castOff?: [number, number][];
}

export const SEA_COLOURS = { leg: "#6fc3ff", selected: "#ffd166", areas: "#ff9f43", castOff: "#36d6c3" } as const;

type Box = { x1: number; y1: number; x2: number; y2: number };

/**
 * Over one placement's visible box: the legs (orange and dashed through a restricted area, the selected target's
 * on top in yellow) and the cast-off tiles.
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
  ctx.restore();
}
