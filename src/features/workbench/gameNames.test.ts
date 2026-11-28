import { describe, expect, it } from "vitest";
import { idsIn, nameParts, type GameNames } from "./gameNames";
import { viewOf } from "./views";

const names: GameNames = { items: { 952: "Spade", 1949: "Chef's hat" }, varbits: { 3534: "OLAF_QUEST_VAR" }, varplayers: {} };

describe("game names", () => {
  it("finds ids, not quantities or values", () => {
    expect(idsIn("Items", "952=1|1949=1&AXE=1")).toEqual([952, 1949]);
    expect(idsIn("Varbits", "15125>17;15125<22")).toEqual([15125, 15125]);
    // In var columns & is the bit-set check and @ a cooldown, not separators.
    expect(idsIn("VarPlayers", "4560&1024;888@20")).toEqual([4560, 888]);
    expect(idsIn("Varbits", "16952>46;15152>0")).toEqual([16952, 15152]);
    expect(idsIn("Skills", "87 Agility")).toEqual([]);
    expect(idsIn("Items", undefined)).toEqual([]);
  });

  it("names the ids it knows and keeps the rest of the cell", () => {
    expect(nameParts("Items", "952=1|1949=1&AXE=1|7=2", names)).toEqual([
      { id: 952, name: "Spade", title: "item 952" }, "=1|", { id: 1949, name: "Chef's hat", title: "item 1949" }, "=1&AXE=1|7=2"]);
    expect(nameParts("Varbits", "3534>59", names)).toEqual([{ id: 3534, name: "OLAF_QUEST_VAR", title: "varbit 3534" }, ">59"]);
    expect(nameParts("Varbits", "3534>59", undefined)).toEqual(["3534>59"]);
    expect(nameParts("VarPlayers", "3534&1024", { ...names, varplayers: { 3534: "QUEST_POINTS", 1024: "WRONG" } }))
      .toEqual([{ id: 3534, name: "QUEST_POINTS", title: "varplayer 3534" }, "&1024"]);
    expect(nameParts("Duration", "952", names)).toEqual(["952"]);
  });
});

describe("views", () => {
  it("names each workbench page", () => {
    expect(viewOf("/")).toBe("home");
    expect(viewOf("/transports")).toBe("transports");
    expect(viewOf("/underground/Kebos")).toBe("underground");
    expect(viewOf("/github/Skretzo/shortest-path/pull/844/files/a..b")).toBe("review");
    expect(viewOf("/nope")).toBe("missing");
  });
});
