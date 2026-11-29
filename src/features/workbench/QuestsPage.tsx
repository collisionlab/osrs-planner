import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import tiles from "../../../tiles.json";
import { OpenPullPicker } from "./OpenPulls";
import { QuestPointsView } from "./QuestPoints";
import { loadQuest, loadQuests, questsPath, unchanged, type QuestList, type QuestPoints } from "./quests";
import "./workbench.css";

const short = (sha: string) => sha.slice(0, 7);
const errorText = (reason: unknown) => String(reason instanceof Error ? reason.message : reason);

/**
 * Quest Helper's quests, one at a time: pick a quest and see where each of its steps points, read
 * from the helper's source at a commit. The URL names the quest and the commit
 * (`/github/Zoinkwiz/quest-helper/quests/COOKS_ASSISTANT?commit=…`); without a commit it opens the
 * default branch's tip and then names it, so a link shows the same points for good.
 */
export function QuestsPage() {
  const { owner = "", repo = "", quest: wanted } = useParams();
  const location = useLocation(), navigate = useNavigate();
  const commit = new URLSearchParams(location.search).get("commit") ?? undefined;
  const [list, setList] = useState<QuestList>();
  const [points, setPoints] = useState<QuestPoints>();
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    const abort = new AbortController();
    setList(undefined); setError("");
    loadQuests(owner, repo, abort.signal, commit).then(loaded => {
      setList(loaded);
      if (!commit) navigate(questsPath(owner, repo, wanted, loaded.commit) + location.hash, { replace: true });
    }, reason => { if (!abort.signal.aborted) setError(errorText(reason)); });
    return () => abort.abort();
  }, [owner, repo, commit]);

  const quest = list?.quests.find(other => other.name === wanted);
  useEffect(() => {
    setPoints(undefined);
    if (!list || !wanted) return;
    const abort = new AbortController();
    loadQuest(owner, repo, wanted, abort.signal, list.commit).then(setPoints,
      reason => { if (!abort.signal.aborted) setError(errorText(reason)); });
    return () => abort.abort();
  }, [list, wanted]);
  useEffect(() => { document.title = `${wanted ? `${wanted} · ` : ""}Quest Helper quests · Workbench`; }, [wanted]);

  const shown = useMemo(() => {
    const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
    return (list?.quests ?? []).filter(other => words.every(word =>
      other.name.toLowerCase().includes(word) || other.helper.toLowerCase().includes(word)));
  }, [list, filter]);
  const index = shown.findIndex(other => other.name === wanted);
  const open = (name: string) => navigate(questsPath(owner, repo, name, list?.commit));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLElement && (event.target.matches("input, textarea, select") || event.target.isContentEditable)
        || event.metaKey || event.ctrlKey || event.altKey) return;
      const next = event.key === "j" ? index + 1 : event.key === "k" ? index - 1 : undefined;
      if (next === undefined || !shown.length) return;
      event.preventDefault();
      open(shown[Math.max(0, Math.min(shown.length - 1, next))].name);
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  }, [index, shown]);
  const changes = useMemo(() => points ? unchanged(points.points) : [], [points]);
  // The chosen quest stays in sight in the list, also when the page opens on it.
  useEffect(() => { document.querySelector(".wb-units [aria-current=true]")?.scrollIntoView({ block: "nearest" }); }, [wanted, list]);

  return <div className="wb-page">
    <header className="wb-header">
      <Link className="wb-brand" to="/">Workbench</Link><span className="wb-tool">Quest Helper quests</span>
      <OpenPullPicker owner={owner} repo={repo} />
      {list && <span className="wb-summary">{list.quests.length} quests at <a href={`https://github.com/${list.repository}/commit/${list.commit}`}
        target="_blank" rel="noreferrer">{short(list.commit)}</a></span>}
      <span className="wb-keys"><kbd>j</kbd>/<kbd>k</kbd> next/previous quest</span>
    </header>
    {error ? <p className="wb-message" role="alert">{error}</p> : !list ? <p className="wb-message" role="status">Loading the quests…</p>
      : <div className="wb-body">
        <nav className="wb-units" aria-label="Quests">
          <input className="wb-filter" type="search" placeholder="Filter quests" aria-label="Filter quests" value={filter}
            onChange={event => setFilter(event.target.value)} />
          <ol>{shown.map(other => <li key={other.name}>
            <button type="button" aria-current={other.name === wanted} onClick={() => open(other.name)}>
              <span className="wb-unit-title">{other.name}</span>
              <span className="wb-unit-meta"><span>{other.helper}</span></span>
            </button>
          </li>)}</ol>
        </nav>
        {!wanted ? <p className="wb-message">Pick a quest to see its step locations.</p>
          : !quest ? <p className="wb-message" role="alert">No quest {wanted} at this commit.</p>
          : !points ? <p className="wb-message" role="status">Reading {quest.helper}…</p>
          : <QuestPointsView repository={points.repository} changes={changes} commitOf={() => points.commit}
            heading={<>{quest.name} <small>{points.points.length} step locations in {points.files.length} file{points.files.length === 1 ? "" : "s"}</small></>} />}
      </div>}
    <footer className="wb-footer">
      <span>Step locations read from the helpers' Java source: steps built with a WorldPoint. Points computed at run time are not shown.</span>
      <span>Tiles and collision {tiles.version}</span>
    </footer>
  </div>;
}
