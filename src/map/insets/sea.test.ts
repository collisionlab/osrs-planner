import { describe, expect, it } from "vitest";
import { castOffTiles, legsByTarget, Nearby, type Leg, type Mooring } from "./sea";

const leg = (kind: Leg["kind"], to: number, cost: number, areas = 0): Leg =>
  ({ kind, to, ticks: cost / 4, areas, cost, heading: 0, corners: [0, 0, 0, 10], runs: [[8, 0, 5]] });

describe("sailing layer", () => {
  it("places the cast-off tiles in the docking box from its south-west corner", () => {
    // A box of range 1: 3 a side, rows from the south; the berth's own row is the middle one
    const mooring = { berth: [100, 200, 0], castOff: { raft: "100000001", skiff: "000010000", sloop: "000000000" } } as unknown as Mooring;
    expect(castOffTiles(mooring, "raft", 1)).toEqual([[99, 199], [101, 201]]);
    expect(castOffTiles(mooring, "skiff", 1)).toEqual([[100, 200]]);
    expect(castOffTiles(mooring, "sloop", 1)).toEqual([]);
  });

  it("groups one kind's legs by target, cheapest first", () => {
    const byTarget = legsByTarget([leg("skiff", 3, 40, 1), leg("skiff", 3, 60), leg("raft", 3, 10), leg("skiff", 5, 8)], "skiff");
    expect([...byTarget.keys()]).toEqual([3, 5]);
    expect(byTarget.get(3)!.map(each => each.cost)).toEqual([40, 60]);
  });

  it("finds a tile's patch and its nearby moorings by kind", () => {
    const nearby = new Nearby({ patch: 16, kinds: ["raft", "skiff", "sloop"], patches: [[190, 187, [4], [4, 7], []]] });
    expect(nearby.patchOf(3047, 3000)).toEqual([3040, 2992, 3055, 3007]);
    expect(nearby.at(3047, 3000, "skiff")).toEqual([4, 7]);
    expect(nearby.at(3047, 3000, "sloop")).toEqual([]);
    expect(nearby.at(10, 10, "raft")).toEqual([]);
  });
});
