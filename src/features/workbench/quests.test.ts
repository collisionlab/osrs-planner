import { describe, expect, it } from "vitest";
import { questOverlay, unchanged, type PointChange, type QuestPoint } from "./quests";

const point = (step: string, x: number): QuestPoint => ({ step, type: "NpcStep", text: "Talk.", target: null, file: "A.java", line: 1, x, y: 3200, plane: 0 });

describe("questOverlay", () => {
  it("draws unchanged points as dots and a moved point with where it was", () => {
    const changes: PointChange[] = [...unchanged([point("a", 3200)]), { status: "moved", point: point("b", 3210), before: point("b", 3205) },
      { status: "removed", point: point("c", 3220), before: null }];
    const overlay = questOverlay(changes, 1);
    expect(overlay.selected).toBe("1");
    expect(overlay.features.map(f => `${f.key}:${f.kind}:${"tone" in f ? f.tone : ""}`)).toEqual([
      "0:point:target", "1:edge:changed", "1:point:removed", "1:point:changed", "2:point:removed"]);
    // A review opens on what changed.
    expect(overlay.anchors.map(f => f.key)).toEqual(["1", "1", "1", "2"]);
    expect(questOverlay(unchanged([point("a", 3200)])).anchors).toHaveLength(1);
  });
});
