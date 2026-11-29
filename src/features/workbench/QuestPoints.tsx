import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import type { WorldPoint } from "../../domain/contracts";
import { insetPin, mapLayers, savedStyle, saveStyle, type MapLayer, type MapStyle } from "../../map/layers";
import { LayerControl } from "../../map/insets/LayerControl";
import type { WorldBox } from "../../map/insets/projection";
import { questOverlay, sourceUrl, tileOf, tileText, type PointChange } from "./quests";
import { useUrlLayerSettings, useWorkbenchLayers } from "./WorkbenchLayers";

const InsetMap = lazy(() => import("../../map/insets/InsetMap").then(module => ({ default: module.InsetMap })));

/** The layers a quest opens with: its points over the release's collision. */
const QUEST_LAYERS = ["collision"];

function Status({ change }: { change: PointChange }) {
  if (change.status === "unchanged") return null;
  const mark = change.status === "added" ? "+" : change.status === "removed" ? "−" : "~";
  return <span className={`wb-badge ${change.status === "moved" ? "changed" : change.status}`} title={change.status}>{mark}</span>;
}

/**
 * A quest's step locations: the inset map with every point (and, in a review, how each changed), over
 * a table of the steps in source order, each linked to its line on GitHub. `commitOf` says which
 * commit a point was read at: the head, or the base for a removed one.
 */
export function QuestPointsView({ repository, changes, commitOf, showStatus, heading }: {
  repository: string;
  changes: PointChange[];
  commitOf(change: PointChange): string;
  showStatus?: boolean;
  heading: ReactNode;
}) {
  const [selected, setSelected] = useState<number>();
  const [focusTile, setFocusTile] = useState<{ point: WorldPoint }>();
  useEffect(() => setSelected(undefined), [changes]);
  const overlay = useMemo(() => questOverlay(changes, selected), [changes, selected]);
  const [settings, updateSettings] = useUrlLayerSettings();
  const [inspected, setInspected] = useState<WorldPoint>();
  const [focusBox, setFocusBox] = useState<WorldBox>();
  const layers = useWorkbenchLayers({ settings, update: updateSettings, defaults: QUEST_LAYERS, overlay, inspected, focus: setFocusBox });
  const [style, setStyle] = useState(savedStyle);
  const styles = Object.entries(mapLayers) as [MapStyle, MapLayer][];
  const choose = (index?: number) => { layers.clearPick(); setSelected(index); };
  useEffect(() => {
    if (selected === undefined) return;
    document.getElementById(`quest-point-${selected}`)?.scrollIntoView({ block: "nearest" });
  }, [selected]);
  return <main className="wb-main">
    <section className="wb-map">
      {insetPin ? <Suspense fallback={<div className="route-map" role="status">Loading inset map…</div>}>
        <InsetMap inspectCoordinates overlay={layers.overlay} focusTile={focusTile} focusBox={focusBox} style={style} insets keepFocus
          onPick={point => { layers.clearPick(); setInspected(point); }} onFallback={() => {}} onView={layers.onView}
          onMoveHub={layers.moveHub} onRoutingCrossing={layers.routing.selectCrossing}
          onSelectFeatures={(keys, point) => {
            const index = keys.map(Number).find(key => Number.isInteger(key) && key >= 0 && key < changes.length);
            if (index !== undefined) { choose(index); return; }
            if (!layers.pick(keys)) setInspected(point);
          }} />
      </Suspense> : <p className="wb-message">Insets are not available for these map tiles.</p>}
      {insetPin && styles.length > 1 && <div className="map-style-toggle wb-style" role="group" aria-label="Map style">
        {styles.map(([id, { label }]) => <button key={id} type="button" aria-pressed={style === id}
          onClick={() => { setStyle(id); saveStyle(id); }}>{label}</button>)}
      </div>}
      {insetPin && <LayerControl layers={layers.layers} onToggle={layers.toggle} />}
    </section>
    {layers.panel}
    {layers.routing.panel && <div className="wb-detail">{layers.routing.panel}</div>}
    <section className="wb-detail" aria-label="Step locations">
      <h2>{heading}</h2>
      {!changes.length ? <p className="wb-note">No step locations were found in this quest's source.</p> : <table className="wb-rows">
        <thead><tr>{showStatus && <th />}<th>#</th><th>Step</th><th>Tile</th><th>Type</th><th>Text</th></tr></thead>
        <tbody>{changes.map((change, index) => {
          const { point } = change;
          return <tr key={index} id={`quest-point-${index}`} className={index === selected ? "selected" : undefined} onClick={() => choose(index)}>
            {showStatus && <td><Status change={change} /></td>}
            <td>{index + 1}</td>
            <td><a href={sourceUrl(repository, commitOf(change), point)} target="_blank" rel="noreferrer" title={`${point.file}:${point.line}`}
              onClick={event => event.stopPropagation()}>{point.step}</a></td>
            <td className="wb-mono">
              <button type="button" className="wb-tile" title="Show on the map"
                onClick={event => { event.stopPropagation(); choose(index); setFocusTile({ point: tileOf(point) }); }}>{tileText(point)}</button>
              {change.before && <> <span className="wb-note">was</span> <button type="button" className="wb-tile" title="Show where it was"
                onClick={event => { event.stopPropagation(); choose(index); setFocusTile({ point: tileOf(change.before!) }); }}><del>{tileText(change.before)}</del></button></>}
            </td>
            <td>{point.type}{point.target && <div className="wb-note wb-mono">{point.target}</div>}</td>
            <td>{point.text}</td>
          </tr>;
        })}</tbody>
      </table>}
    </section>
  </main>;
}
