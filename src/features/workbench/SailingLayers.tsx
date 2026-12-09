import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { WorldPoint } from "../../domain/contracts";
import type { MapFeature } from "../../map/insets/features";
import type { MapLayerEntry } from "../../map/insets/LayerControl";
import type { WorldBox } from "../../map/insets/projection";
import type { RoutingData, RoutingOptions } from "../../map/insets/routing";
import { TONES } from "../../map/insets/routeStyles";
import { BOAT_KINDS, castOffTiles, legsByTarget, legsPath, mooringsPath, Nearby, nearbyPath, SEA_COLOURS, type BoatKind, type LegsFile,
  type Mooring, type NearbyFile } from "../../map/insets/sea";

/** The sailing layers, as the page's URL names them; the layer control shows them as one entry, `sailing`. */
export const SAILING_LAYERS = ["sea-areas", "boat-reach", "sea-wide", "moorings", "sea-nearby"] as const;
/** The layer control's entry for them all, and the ones it turns on. */
export const SAILING_ENTRY = "sailing";
export const SAILING_DEFAULTS: readonly string[] = ["sea-areas", "moorings"];

/** The restricted sea areas in words, with the part a boat needs fitted to enter. */
const SEA_AREAS: Record<string, string> = { open: "open water", tempor_tantrum: "Tempor Tantrum (stormy sails)", fetid: "fetid (inoculation station)",
  crystalline: "crystal-flecked (adamant keel)", kelp: "kelp (adamant helm)", northern: "icy (eternal brazier)" };
/** The 16 headings, from south clockwise, as the plugin numbers them. */
const HEADINGS = ["S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW", "N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE"];

/** A set of boat kinds (`raft+skiff`) in words. */
const kinds = (name: string) => name === "none" ? "no boat" : name === BOAT_KINDS.join("+") ? "every boat" : name.split("+").join(", ");

const mooringKey = (id: number) => `mooring:${id}`;
const point = ([x, y, plane]: [number, number, number]): WorldPoint => ({ x, y, plane });
const tile = (p: WorldPoint) => `${p.x} ${p.y} ${p.plane}`;
const inBox = (p: WorldPoint, box: WorldBox) => p.plane === box.plane && p.x >= box.x1 && p.x <= box.x2 && p.y >= box.y1 && p.y <= box.y2;
const message = (reason: unknown) => String(reason instanceof Error ? reason.message : reason);

function Legend({ classes, palette, words }: { classes: string[]; palette: string[]; words(name: string): string }) {
  return <p className="wb-legend">{classes.map((name, i) =>
    <span key={name}><span className="wb-key" style={{ borderColor: palette[i] }} />{words(name)}</span>)}</p>;
}

function KindPicker({ kind, setKind, name }: { kind: BoatKind; setKind(kind: BoatKind): void; name: string }) {
  return <div className="wb-families" role="radiogroup" aria-label="Boat kind">
    {BOAT_KINDS.map(each => <label key={each}>
      <input type="radio" name={name} checked={kind === each} onChange={() => setKind(each)} />{each}
    </label>)}
  </div>;
}

/**
 * The plugin's sailing layer from the pinned routing release, as workbench layers: the sea by area, which boat
 * kinds fit each sea tile, which it is wide for, the moorings, and the moorings nearest each patch of sea. The
 * pyramids, a mooring's legs and cast-off tiles, and the nearby lines draw on the routing canvas (`options`); the
 * moorings are features. Clicking a mooring selects it; with the nearby layer on, clicking the sea picks its patch.
 */
export function useSailingLayers({ shown, toggle, data, inspected, boxes, zoomedOut, focus }: {
  shown: readonly string[];
  /** Turns one of the sailing layers on or off. */
  toggle(id: typeof SAILING_LAYERS[number], on: boolean): void;
  /** The routing release, once loaded; its manifest says whether it has a sailing layer. */
  data?: RoutingData;
  /** A tile clicked on the map. */
  inspected?: WorldPoint;
  /** The map's boxes in view, and whether it is zoomed out too far to tell tiles apart. */
  boxes?: WorldBox[];
  zoomedOut: boolean;
  focus(box: WorldBox): void;
}) {
  const sailing = data?.manifest.sailing;
  const on = (id: typeof SAILING_LAYERS[number]) => shown.includes(id);
  const mooringsOn = on("moorings"), nearbyOn = on("sea-nearby");
  const [error, setError] = useState("");
  const [kind, setKind] = useState<BoatKind>("sloop");

  // The moorings, for their layer and to name the nearby table's.
  const [moorings, setMoorings] = useState<Mooring[]>();
  useEffect(() => {
    if (!sailing || moorings || !(mooringsOn || nearbyOn)) return;
    data!.json<Mooring[]>(mooringsPath).then(setMoorings, reason => setError(message(reason)));
  }, [data, sailing, mooringsOn, nearbyOn, moorings]);
  const [nearby, setNearby] = useState<Nearby>();
  useEffect(() => {
    if (!sailing || nearby || !nearbyOn) return;
    data!.json<NearbyFile>(nearbyPath).then(file => setNearby(new Nearby(file)), reason => setError(message(reason)));
  }, [data, sailing, nearbyOn, nearby]);

  // A click picks the mooring whose land or berth it is on (or next to); on the sea, the nearby layer's patch.
  const [mooring, setMooring] = useState<number>();
  const [patch, setPatch] = useState<WorldPoint>();
  useEffect(() => {
    if (!inspected) return;
    const near = (p: [number, number, number]) => p[2] === inspected.plane && Math.max(Math.abs(p[0] - inspected.x), Math.abs(p[1] - inspected.y)) <= 1;
    const found = mooringsOn ? moorings?.find(each => near(each.land) || near(each.berth)) : undefined;
    if (found) setMooring(found.id);
    else if (nearbyOn && inspected.plane === 0 && nearby && BOAT_KINDS.some(each => nearby.at(inspected.x, inspected.y, each).length)) setPatch(inspected);
  }, [inspected]);

  // The selected mooring's legs, loaded when it is picked.
  const [legs, setLegs] = useState<LegsFile>();
  const [target, setTarget] = useState<number>();
  useEffect(() => {
    setTarget(undefined);
    if (!sailing || mooring === undefined) return;
    let cancelled = false;
    data!.json<LegsFile>(legsPath(mooring)).then(file => { if (!cancelled) setLegs(file); }, reason => { if (!cancelled) setError(message(reason)); });
    return () => { cancelled = true; };
  }, [data, sailing, mooring]);

  const selectedMooring = mooringsOn ? moorings?.find(each => each.id === mooring) : undefined;
  const byTarget = useMemo(() => legs && selectedMooring && legs.from === selectedMooring.id ? legsByTarget(legs.legs, kind) : undefined,
    [legs, selectedMooring, kind]);
  const nearbyIds = nearbyOn && nearby && patch ? nearby.at(patch.x, patch.y, kind) : undefined;
  const byId = useMemo(() => new Map(moorings?.map(each => [each.id, each])), [moorings]);

  const options = useMemo<Partial<RoutingOptions>>(() => {
    const sea: NonNullable<RoutingOptions["sea"]> = {};
    if (selectedMooring && sailing) {
      sea.castOff = castOffTiles(selectedMooring, kind, sailing.dockingRange);
      // Every target's cheapest leg, and every leg to the target picked in the panel
      sea.legs = byTarget ? [...byTarget.entries()].flatMap(([to, list]) => to === target ? list : list.slice(0, 1)) : undefined;
      sea.selectedTarget = target;
    }
    if (nearbyIds && nearby && patch) {
      sea.nearby = { bounds: nearby.patchOf(patch.x, patch.y), berths: nearbyIds.flatMap(id => byId.get(id) ? [[byId.get(id)!.berth[0], byId.get(id)!.berth[1]] as [number, number]] : []) };
    }
    return { seaAreas: !!sailing && on("sea-areas"), boatReach: !!sailing && on("boat-reach"), seaWide: !!sailing && on("sea-wide"),
      sea: sea.legs || sea.castOff || sea.nearby ? sea : undefined };
  }, [sailing, shown.join(","), selectedMooring, kind, byTarget, target, nearbyIds?.join(","), patch, byId]);

  // Zoomed out, each mooring is a named dot; close in, its land tile, berth and docking box.
  const features = useMemo<MapFeature[]>(() => {
    if (!mooringsOn || !moorings || !sailing) return [];
    const range = sailing.dockingRange;
    return moorings.flatMap(each => {
      const key = mooringKey(each.id), land = point(each.land), berth = point(each.berth);
      const title = `${each.name} mooring${Object.keys(each.skills).length || each.quests.length ? `\nneeds ${[
        ...Object.entries(each.skills).map(([skill, level]) => `${level} ${skill}`), ...each.quests].join(", ")}` : ""}`;
      if (zoomedOut) return [{ kind: "hub", key, point: land, tone: "mooring", label: each.name, title, station: true } as MapFeature];
      if (!boxes?.some(box => inBox(land, box) || inBox(berth, box))) return [];
      return [
        { kind: "region", key, plane: berth.plane, bounds: [berth.x - range, berth.y - range, berth.x + range, berth.y + range], tone: "mooring", dashed: true },
        { kind: "edge", key, from: land, to: berth, tone: "mooring", spoke: true, title },
        { kind: "point", key, point: berth, tone: "mooring", role: "origin", title: `${each.name} berth` },
        { kind: "point", key, point: land, tone: "mooring", role: "destination", title },
      ] as MapFeature[];
    });
  }, [mooringsOn, moorings, sailing, zoomedOut, boxes]);

  /** The layers' items under a click: true when one was picked. */
  const pick = (keys: string[]) => {
    const id = keys.find(key => key.startsWith("mooring:"));
    if (id === undefined) return false;
    setMooring(Number(id.slice("mooring:".length)));
    return true;
  };

  const show = (p: WorldPoint, around = 10) => focus({ plane: p.plane, x1: p.x - around, y1: p.y - around, x2: p.x + around, y2: p.y + around });
  const missing = data && !sailing ? "The pinned routing release has no sailing layer." : undefined;
  const status = error ? <span role="alert" className="wb-warning">{error}</span> : !data ? <span role="status">Loading verified routing layers…</span> : missing;
  // Each sailing layer, with its own legend or settings while it is on
  const parts: { id: typeof SAILING_LAYERS[number]; label: string; title: string; options?: ReactNode; status?: ReactNode }[] = [
    { id: "sea-areas", label: "Sea areas", title: "The plugin's sea: open water, and the restricted areas a boat enters only with a part fitted",
      options: sailing && <Legend {...sailing.seaAreas} words={name => SEA_AREAS[name] || name} /> },
    { id: "boat-reach", label: "Boat reach",
      title: "Which boat kinds can be on each sea tile, every part fitted: the hull is clear facing some heading, and a berth reaches it",
      options: sailing && <Legend {...sailing.boatReach} words={kinds} /> },
    { id: "sea-wide", label: "Wide water",
      title: "Which boat kinds each sea tile is wide for: the hull can't touch anything from on it or within half a tile, so a move over it needs no hull check",
      options: sailing && <Legend {...sailing.seaWide} words={kinds} /> },
    { id: "moorings", label: "Moorings", status: !moorings ? "Loading…" : undefined,
      title: "Where boats are boarded and left; click one for where each boat can cast off and its stored legs to the other moorings",
      options: sailing && <>
        <KindPicker kind={kind} setKind={setKind} name="mooring-kind" />
        <p className="wb-legend">
          <span><span className="wb-key" style={{ borderColor: SEA_COLOURS.castOff }} />casts off</span>
          <span><span className="wb-key" style={{ borderColor: SEA_COLOURS.leg }} />cheapest leg</span>
          <span><span className="wb-key dashed" style={{ borderColor: SEA_COLOURS.areas }} />through an area</span>
          <span><span className="wb-key" style={{ borderColor: SEA_COLOURS.selected }} />picked target</span>
        </p>
      </> },
    { id: "sea-nearby", label: "Nearby moorings", status: !nearby ? "Loading…" : !patch ? "Click the sea" : undefined,
      title: `The moorings a boat kind reaches quickest from each ${sailing?.patch ?? 16}-tile patch of sea, which the plugin tries first; click the sea`,
      options: sailing && !mooringsOn && <KindPicker kind={kind} setKind={setKind} name="nearby-kind" /> },
  ];
  const layers: MapLayerEntry[] = [{
    id: SAILING_ENTRY, label: "Sailing", swatch: sailing?.seaAreas.palette[0] ?? "#4fa3e0", on: SAILING_LAYERS.some(on), disabled: !!missing,
    status, title: missing ?? "The plugin's sailing layer: its sea, moorings and stored legs",
    options: sailing && <div className="wb-sailing-layers">{parts.map(part => <div key={part.id}>
      <label title={part.title}><input type="checkbox" checked={on(part.id)} onChange={event => toggle(part.id, event.target.checked)} /> {part.label}</label>
      {on(part.id) && part.status && <p className="wb-note">{part.status}</p>}
      {on(part.id) && part.options}
    </div>)}</div>,
  }];

  const name = (id: number) => byId.get(id)?.name ?? `mooring ${id}`;
  const areaNames = (bits: number) => (sailing?.areas ?? []).filter((_, i) => bits & (1 << i)).map(area => SEA_AREAS[area] || area);
  const targets = byTarget ? [...byTarget.entries()].sort((a, b) => a[1][0].ticks - b[1][0].ticks) : [];
  const castOff = selectedMooring && sailing ? castOffTiles(selectedMooring, kind, sailing.dockingRange).length : 0;
  const panel = selectedMooring || nearbyIds ? <section className="wb-panel-body" aria-label="Sailing">
    {selectedMooring && <div aria-label="Mooring">
      <h3><i className="wb-swatch" style={{ background: TONES.mooring }} />{selectedMooring.name} <small>mooring {selectedMooring.id}</small></h3>
      <dl className="wb-facts">
        <dt>Land</dt><dd><button type="button" className="wb-tile" onClick={() => show(point(selectedMooring.land))}>{tile(point(selectedMooring.land))}</button></dd>
        <dt>Berth</dt><dd><button type="button" className="wb-tile" onClick={() => show(point(selectedMooring.berth))}>{tile(point(selectedMooring.berth))}</button></dd>
        <dt>Boats</dt><dd>{selectedMooring.vessels.join(", ")}</dd>
        <dt>Needs</dt><dd>{[...Object.entries(selectedMooring.skills).map(([skill, level]) => <span key={skill} className="wb-chip skill">{level} {skill}</span>),
          ...selectedMooring.quests.map(quest => <span key={quest} className="wb-chip quest">{quest}</span>),
          ...selectedMooring.varbits.map(varbit => <span key={varbit} className="wb-chip">{varbit}</span>)]}
          {!Object.keys(selectedMooring.skills).length && !selectedMooring.quests.length && !selectedMooring.varbits.length && "nothing"}</dd>
        <dt>Shipwright</dt><dd>{selectedMooring.shipwright ? "yes: boats can be recovered here" : "no"}</dd>
        <dt>Casts off</dt><dd>{BOAT_KINDS.map(each => <span key={each} className="wb-note">
          {each}: {castOffTiles(selectedMooring, each, sailing!.dockingRange).length} tiles, legs to {selectedMooring.legsTo[each] ?? 0}{" "}</span>)}</dd>
      </dl>
      <p>{kind}: {castOff ? `${castOff} tiles to cast off from` : <b>can't cast off here</b>} · {targets.length} moorings by stored leg
        {!legs || legs.from !== selectedMooring.id ? " · loading…" : ""}</p>
      {targets.length > 0 && <details open>
        <summary>Legs, quickest first (ticks at the fastest hull speed)</summary>
        <ul className="wb-steps">{targets.map(([to, list]) => <li key={to}>
          <button type="button" className="wb-link" aria-pressed={target === to} onClick={() => setTarget(target === to ? undefined : to)}>{name(to)}</button>
          {" · "}{list[0].ticks} ticks · {list[0].runs.length} runs{list[0].areas > 0 && <> · {areaNames(list[0].areas).join(", ")}</>}
          {list.length > 1 && <> · {list.length - 1} more by fewer parts: {list.slice(1).map(each =>
            `${each.ticks} ticks${each.areas ? ` (${areaNames(each.areas).join(", ")})` : " (open water)"}`).join("; ")}</>}
          {target === to && <ol className="wb-steps">{list[0].runs.map(([heading, slowed, ticks], i) =>
            <li key={i}>{HEADINGS[heading] ?? heading} for {ticks} ticks{slowed ? " (slowed)" : ""}</li>)}</ol>}
        </li>)}</ul>
      </details>}
    </div>}
    {nearbyIds && patch && nearby && <div aria-label="Nearby moorings">
      <h3>Patch {nearby.patchOf(patch.x, patch.y).slice(0, 2).join(" ")} <small>{nearby.file.patch} tiles a side</small></h3>
      <p>The moorings a {kind} reaches quickest from here, which the plugin tries first:</p>
      <ol className="wb-steps">{nearbyIds.map(id => <li key={id}>
        <button type="button" className="wb-link" onClick={() => byId.get(id) && show(point(byId.get(id)!.berth), 20)}>{name(id)}</button>
      </li>)}</ol>
      {!nearbyIds.length && <p>None for a {kind}.</p>}
    </div>}
  </section> : null;

  const wanted = SAILING_LAYERS.some(on);
  return { layers, options, features, panel, pick, wanted, selected: selectedMooring && mooringKey(selectedMooring.id) };
}
