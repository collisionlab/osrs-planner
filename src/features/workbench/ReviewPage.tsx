import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import tiles from "../../../tiles.json";
import { insetPin, mapLayers, savedStyle, saveStyle, type MapLayer, type MapStyle } from "../../map/layers";
import { LayerControl } from "../../map/insets/LayerControl";
import type { WorldBox } from "../../map/insets/projection";
import { diffLineUrl, githubUrl, loadHeads, loadReview, parseSource, row, sourceLabel, sourcePath,
  type Review, type ReviewUnit, type RowChange, type TransportRow } from "./api";
import type { WorldPoint } from "../../domain/contracts";
import { OpenPullPicker } from "./OpenPulls";
import { QuestPointsView } from "./QuestPoints";
import { changedFirst, questsPath, type QuestChange } from "./quests";
import { loadCollisionManifest, type CollisionManifest } from "./provenance";
import { changeOfKey, unitOverlay } from "./review";
import { Named, useGameNames } from "./gameNames";
import { useUrlLayerSettings, useWorkbenchLayers } from "./WorkbenchLayers";
import "./workbench.css";

const InsetMap = lazy(() => import("../../map/insets/InsetMap").then(module => ({ default: module.InsetMap })));

const point = (p?: WorldPoint | null) => p ? `${p.x} ${p.y} ${p.plane}` : "—";
const short = (sha: string) => sha.slice(0, 7);
/** Fields shown for every row; the rest only when they change. */
const DETAIL = ["Skills", "Items", "Quests", "Varbits", "VarPlayers", "Duration", "Display info", "Vessels", "Dock", "Shipwright"];
/** The columns a row's ends and label come from: a Sailing mooring has `Land`, `Berth` and `Name`. */
const endField = (row: TransportRow, end: "origin" | "destination") =>
  end === "origin" ? ("Land" in row.fields ? "Land" : "Origin") : ("Berth" in row.fields ? "Berth" : "Destination");
const labelField = (row: TransportRow) =>
  ["menuOption menuTarget objectID", "Info", "Name"].find(name => row.fields[name]) ?? "menuOption menuTarget objectID";

/** The selected unit, kept in the URL's hash (`#unit=transports-5872`) so a link can point at one. */
function useHashUnit(units: ReviewUnit[]) {
  const read = () => new URLSearchParams(window.location.hash.slice(1)).get("unit");
  const [wanted, setWanted] = useState(read);
  useEffect(() => {
    const onHash = () => setWanted(read());
    addEventListener("hashchange", onHash); return () => removeEventListener("hashchange", onHash);
  }, []);
  const index = Math.max(0, units.findIndex(unit => unit.id === wanted));
  const select = (next: number) => {
    const unit = units[Math.min(Math.max(next, 0), units.length - 1)];
    if (!unit) return;
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}#unit=${unit.id}`);
    setWanted(unit.id);
  };
  return { index, select };
}

function ChangeBadge({ kind }: { kind: RowChange["kind"] }) {
  return <span className={`wb-badge ${kind}`}>{kind === "added" ? "+" : kind === "removed" ? "−" : "~"}</span>;
}

function UnitCounts({ unit }: { unit: ReviewUnit }) {
  const counts = { added: 0, removed: 0, changed: 0 };
  for (const change of unit.changes) counts[change.kind]++;
  return <span className="wb-counts">
    {counts.added > 0 && <span className="added">+{counts.added}</span>}
    {counts.removed > 0 && <span className="removed">−{counts.removed}</span>}
    {counts.changed > 0 && <span className="changed">~{counts.changed}</span>}
  </span>;
}

function RowTable({ review, unit, selected, onSelect, onShow }: { review: Review; unit: ReviewUnit; selected?: RowChange;
  onSelect(change: RowChange): void; onShow(point: WorldPoint): void }) {
  const [links, setLinks] = useState<Map<RowChange, string>>(new Map());
  useEffect(() => {
    let live = true;
    void Promise.all(unit.changes.map(async change => [change, await diffLineUrl(review, unit.file,
      row(change).line, change.head ? "R" : "L")] as const)).then(entries => { if (live) setLinks(new Map(entries)); });
    return () => { live = false; };
  }, [review, unit]);
  const names = useGameNames(useMemo(() => unit.changes.flatMap(change => [change.base?.fields ?? {}, change.head?.fields ?? {},
    ...change.fields.flatMap(field => [{ [field.name]: field.before }, { [field.name]: field.after }])]), [unit]));
  return <table className="wb-rows">
    <thead><tr><th /><th>Line</th><th>Origin</th><th>Destination</th><th>Object / info</th><th>Details</th></tr></thead>
    <tbody>{unit.changes.map(change => {
      const shown = row(change);
      const changed = new Map(change.fields.map(field => [field.name, field]));
      const cell = (name: string, value?: string) => {
        const field = changed.get(name);
        const named = (text: string) => <Named field={name} text={text} names={names} />;
        return field ? <><del>{field.before ? named(field.before) : "∅"}</del> → <ins>{field.after ? named(field.after) : "∅"}</ins></>
          : value && named(value);
      };
      const details = DETAIL.filter(name => shown.fields[name] || changed.has(name));
      return <tr key={`${shown.line}-${change.kind}`} className={change === selected ? "selected" : undefined} onClick={() => onSelect(change)}>
        <td><ChangeBadge kind={change.kind} /></td>
        <td><a href={links.get(change)} target="_blank" rel="noreferrer" onClick={event => event.stopPropagation()}>{change.head ? "" : "was "}{shown.line}</a></td>
        {(["origin", "destination"] as const).map(end => <td key={end} className="wb-mono">
          {shown[end] ? <button type="button" className="wb-tile" title="Show on the map"
            onClick={event => { event.stopPropagation(); onSelect(change); onShow(shown[end]!); }}>{cell(endField(shown, end), point(shown[end]))}</button> : "—"}
        </td>)}
        <td>{cell(labelField(shown), shown.fields[labelField(shown)])}</td>
        <td className="wb-details">{details.map(name => <span key={name}><b>{name}</b> {cell(name, shown.fields[name])}</span>)}</td>
      </tr>;
    })}</tbody>
  </table>;
}

function QuestCounts({ quest }: { quest: QuestChange }) {
  const { added, removed, changed } = quest.counts;
  return <span className="wb-counts">
    {added > 0 && <span className="added">+{added}</span>}
    {removed > 0 && <span className="removed">−{removed}</span>}
    {changed > 0 && <span className="changed">~{changed}</span>}
  </span>;
}

/**
 * A Quest Helper review: the quests whose step locations the diff changes, and each quest's points
 * with how they changed (moved points show where they were). `j`/`k` move between quests.
 */
function QuestReviewBody({ review }: { review: Review }) {
  const [index, setIndex] = useState(0);
  const quests = review.quests;
  const quest = quests[Math.min(index, quests.length - 1)];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.metaKey || event.ctrlKey) return;
      if (event.key === "j") setIndex(i => Math.min(quests.length - 1, i + 1));
      else if (event.key === "k") setIndex(i => Math.max(0, i - 1));
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, [quests]);
  const [owner, repo] = review.repository.split("/");
  const points = useMemo(() => quest ? changedFirst(quest.points) : [], [quest]);
  if (!quest) return <p className="wb-message">This diff moves, adds or removes no quest step locations.</p>;
  return <div className="wb-body">
    <nav className="wb-units" aria-label="Quests">
      <ol>{quests.map((other, i) => <li key={other.quest.name}>
        <button type="button" aria-current={other === quest} onClick={() => setIndex(i)}>
          <span className="wb-unit-title">{other.quest.name}</span>
          <span className="wb-unit-meta"><span>{other.status === "changed" ? other.quest.helper : `${other.quest.helper} (${other.status})`}</span>
            <QuestCounts quest={other} /></span>
        </button>
      </li>)}</ol>
    </nav>
    <QuestPointsView repository={review.repository} changes={points} showStatus
      commitOf={change => change.status === "removed" ? review.mergeBase : review.head}
      heading={<>{quest.quest.name} <small>{quest.points.length} step locations ·{" "}
        <Link to={questsPath(owner, repo, quest.quest.name, quest.status === "removed" ? review.mergeBase : review.head)}>the whole quest at this commit</Link></small></>} />
  </div>;
}

/** The layers a review opens with: the pull request's rows over the release's collision. */
const REVIEW_LAYERS = ["collision"];

export function ReviewPage() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const kind = location.pathname.includes("/compare/") ? "compare" : "pull";
  const source = useMemo(() => parseSource(params.owner, params.repo, kind, kind === "pull" ? params.number : params["*"], params.range),
    [params.owner, params.repo, params.number, params["*"], params.range, kind]);
  const [review, setReview] = useState<Review>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!source) { setError("Not a GitHub pull request or compare URL."); return; }
    const abort = new AbortController();
    setReview(undefined); setError("");
    loadReview(source, abort.signal).then(loaded => {
      // A pull request as it is now: name the push in the URL, so the link shows these rows for good.
      if (source.kind === "pull" && !source.range) {
        navigate(sourcePath({ ...source, range: { base: loaded.base, head: loaded.head } }) + location.search + location.hash, { replace: true });
      }
      setReview(loaded);
    }, reason => { if (!abort.signal.aborted) setError(String(reason instanceof Error ? reason.message : reason)); });
    return () => abort.abort();
  }, [source]);
  // A link names one push; say so when the pull request has moved on.
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    setNewer(false);
    if (source?.kind !== "pull" || !source.range) return;
    const abort = new AbortController();
    loadHeads(source, abort.signal).then(heads => setNewer(heads.head !== source.range!.head), () => {});
    return () => abort.abort();
  }, [source]);
  const units = review?.units ?? [];
  const { index, select } = useHashUnit(units);
  const unit = units[index];
  const [selectedChange, setSelectedChange] = useState<RowChange>();
  const [focusTile, setFocusTile] = useState<{ point: WorldPoint }>();
  useEffect(() => setSelectedChange(undefined), [unit]);
  const rows = useMemo(() => unit && unitOverlay(unit, selectedChange), [unit, selectedChange]);
  // The workbench's layers under the rows: the release's collision unless the URL says otherwise.
  const [settings, updateSettings] = useUrlLayerSettings();
  const [inspected, setInspected] = useState<WorldPoint>();
  const [focusBox, setFocusBox] = useState<WorldBox>();
  const layers = useWorkbenchLayers({ settings, update: updateSettings, defaults: REVIEW_LAYERS, overlay: rows, inspected, focus: setFocusBox });
  const chooseChange = (change?: RowChange) => { layers.clearPick(); setSelectedChange(change); };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.metaKey || event.ctrlKey) return;
      if (event.key === "j") select(index + 1);
      else if (event.key === "k") select(index - 1);
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, [index, units]);
  useEffect(() => { document.title = source ? `Review ${sourceLabel(source)} · Workbench` : "Workbench"; }, [source]);
  const [style, setStyle] = useState(savedStyle);
  const [collisionManifest, setCollisionManifest] = useState<CollisionManifest>();
  useEffect(() => { const abort = new AbortController(); loadCollisionManifest(abort.signal).then(setCollisionManifest, () => {}); return () => abort.abort(); }, []);
  const styles = Object.entries(mapLayers) as [MapStyle, MapLayer][];
  const counts = review?.counts;
  return <div className="wb-page">
    <header className="wb-header">
      <span className="wb-brand">Workbench</span>
      <Link className="wb-tool" to="/">{review?.kind === "quests" ? "Quest review" : "Transport review"}</Link>
      {source && <OpenPullPicker owner={source.owner} repo={source.repo} current={source.kind === "pull" ? source.number : undefined} />}
      {source && <a className="wb-source" href={review ? githubUrl(review) : undefined} target="_blank" rel="noreferrer">{sourceLabel(source)}</a>}
      {review?.headSubject && <span className="wb-title">{review.headSubject}</span>}
      {counts && review?.kind === "quests" && review.quests.length > 0 && <span className="wb-summary">{review.quests.length} quest{review.quests.length === 1 ? "" : "s"} · <span className="added">+{counts.added}</span> <span className="removed">−{counts.removed}</span> <span className="changed">~{counts.changed}</span> step locations</span>}
      {counts && units.length > 0 && <span className="wb-summary">{units.length} changes · <span className="added">+{counts.added}</span> <span className="removed">−{counts.removed}</span> <span className="changed">~{counts.changed}</span> rows</span>}
      <span className="wb-keys"><kbd>j</kbd>/<kbd>k</kbd> next/previous</span>
    </header>
    {newer && source?.kind === "pull" && <p className="wb-warning wb-newer" role="status">
      This is an older push of the pull request. <Link to={sourcePath({ ...source, range: undefined })}>Open the latest push</Link>
    </p>}
    {error ? <p className="wb-message" role="alert">{error}</p> : !review ? <p className="wb-message" role="status">Loading the review…</p>
      : review.kind === "quests" ? <QuestReviewBody review={review} />
      : !units.length ? <p className="wb-message">This diff changes no transport, destination or Sailing rows.</p> : <div className="wb-body">
      <nav className="wb-units" aria-label="Changes">
        <ol>{units.map((other, i) => <li key={other.id}>
          <button type="button" aria-current={i === index} onClick={() => select(i)}>
            <span className="wb-unit-title">{other.title}</span>
            <span className="wb-unit-meta"><span>{other.file.split("/").at(-1)}:{row(other.changes[0]).line}</span><UnitCounts unit={other} /></span>
          </button>
        </li>)}</ol>
      </nav>
      <main className="wb-main">
        <section className="wb-map">
          {insetPin && rows ? <Suspense fallback={<div className="route-map" role="status">Loading inset map…</div>}>
            <InsetMap inspectCoordinates overlay={layers.overlay} focusTile={focusTile} focusBox={focusBox} style={style} insets keepFocus
              onPick={point => { layers.clearPick(); setInspected(point); }} onFallback={() => {}} onView={layers.onView} onMoveHub={layers.moveHub} onRoutingCrossing={layers.routing.selectCrossing}
              onSelectFeatures={(keys, point) => {
                const change = keys.map(key => changeOfKey(unit, key)).find(Boolean);
                if (change) { chooseChange(change); return; }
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
        <section className="wb-detail" aria-label="Rows">
          <h2>{unit.title} <small>{unit.file}</small></h2>
          <RowTable review={review} unit={unit} selected={selectedChange} onSelect={chooseChange} onShow={point => setFocusTile({ point })} />
        </section>
      </main>
    </div>}
    <footer className="wb-footer">
      {review && <span>Comparing <a href={`https://github.com/${review.repository}/commit/${review.mergeBase}`}>{short(review.mergeBase)}</a> (merge base)
        → <a href={`https://github.com/${review.repository}/commit/${review.head}`}>{short(review.head)}</a></span>}
      <span>Tiles and collision {tiles.version}</span>
      {/* The pull request's rows are drawn over collision from the tiles release, never from the pull request. */}
      <span className="wb-prov differs" title="Collision comes from the tiles release, not from this pull request">
        Collision dumped by {collisionManifest?.dumperSource ? `${collisionManifest.dumperSource.repository.split("/")[1]}@${collisionManifest.dumperSource.rev.slice(0, 7)}` : "an unknown commit"}
        {collisionManifest?.cacheId !== undefined ? ` from cache ${collisionManifest.cacheId}` : ""}, not from this pull request</span>
      {insetPin && <span>Insets {insetPin.version.slice(0, 12)}</span>}
    </footer>
  </div>;
}
