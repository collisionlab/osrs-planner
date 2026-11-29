import type { WorldPoint } from "../../domain/contracts";
import type { FeatureOverlay, MapFeature } from "../../map/insets/features";

/**
 * Quest Helper's step locations, from the planner service (`shortestpath.workbench.QuestHelperReview`),
 * which reads them from the helpers' Java source at a commit: each step built with a `WorldPoint`,
 * named after the field it is stored in.
 */

export interface QuestRef {
  /** `QuestHelperQuest`'s constant, such as `COOKS_ASSISTANT`. */
  name: string;
  /** The helper class. */
  helper: string;
  /** The helper's file. */
  path: string;
}

export interface QuestPoint {
  /** The field the step is stored in, or `Class@line`. */
  step: string;
  /** The step's class (`NpcStep`), or the helper method that builds it (`bookTake()`). */
  type: string;
  /** The step's text as written, string literals joined. */
  text: string;
  /** The NPC, object or item id argument as written (`NpcID.COOK`). */
  target: string | null;
  file: string;
  line: number;
  x: number;
  y: number;
  plane: number;
}

export interface QuestList { repository: string; commit: string; quests: QuestRef[] }
export interface QuestPoints { repository: string; commit: string; quest: QuestRef; files: string[]; points: QuestPoint[] }

export type PointStatus = "added" | "removed" | "moved" | "unchanged";
/** A point in a review: as it is at the head (as it was, for a removed one), and where a moved one was. */
export interface PointChange { status: PointStatus; point: QuestPoint; before: QuestPoint | null }
export interface QuestChange {
  quest: QuestRef;
  status: "added" | "removed" | "changed";
  counts: Record<"added" | "removed" | "changed", number>;
  points: PointChange[];
}

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/workbench/v1${path}`, { signal });
  if (!response.ok) {
    const message = await response.json().then(body => body?.error, () => undefined);
    throw new Error(message || `The workbench service answered ${response.status}.`);
  }
  return response.json();
}

const at = (commit?: string) => commit ? `?commit=${commit}` : "";

export const loadQuests = (owner: string, repo: string, signal: AbortSignal, commit?: string) =>
  get<QuestList>(`/github/${owner}/${repo}/quests${at(commit)}`, signal);

export const loadQuest = (owner: string, repo: string, quest: string, signal: AbortSignal, commit?: string) =>
  get<QuestPoints>(`/github/${owner}/${repo}/quests/${quest}${at(commit)}`, signal);

/** The quest list's page, and one quest's. */
export const questsPath = (owner: string, repo: string, quest?: string, commit?: string) =>
  `/github/${owner}/${repo}/quests${quest ? `/${quest}` : ""}${at(commit)}`;

/** A point's line on GitHub, at the commit it was read from. */
export const sourceUrl = (repository: string, commit: string, point: QuestPoint) =>
  `https://github.com/${repository}/blob/${commit}/${point.file}#L${point.line}`;

export const tileOf = (point: QuestPoint): WorldPoint => ({ x: point.x, y: point.y, plane: point.plane });
export const tileText = (point: QuestPoint) => `${point.x} ${point.y} ${point.plane}`;

/** A review's points with the changed ones first, each group in source order. */
export const changedFirst = (changes: PointChange[]) =>
  [...changes.filter(change => change.status !== "unchanged"), ...changes.filter(change => change.status === "unchanged")];

/** A quest's points as a review's, all unchanged. */
export const unchanged = (points: QuestPoint[]): PointChange[] => points.map(point => ({ status: "unchanged", point, before: null }));

const title = (change: PointChange, index: number) => {
  const { point } = change;
  const status = change.status === "unchanged" ? "" : ` (${change.status}${change.before ? ` from ${tileText(change.before)}` : ""})`;
  return `${index + 1}. ${point.step}${status}\n${point.type}${point.target ? ` ${point.target}` : ""}\n${point.text}\n${tileText(point)}`;
};

/**
 * The points on the inset map, keyed by their index so a click selects the row: an unchanged point is
 * a dot (seen from across the world), an added one solid green, a removed one dashed red, and a moved
 * one yellow with an arrow from where it was. The anchors (what the map lays out and opens on) are the
 * changed points when any changed, as in a review, else all of them.
 */
export function questOverlay(changes: PointChange[], selected?: number): FeatureOverlay {
  const features: MapFeature[] = [];
  changes.forEach((change, index) => {
    const key = String(index), point = tileOf(change.point), text = title(change, index);
    if (change.status === "moved" && change.before) {
      const before = tileOf(change.before);
      features.push({ kind: "edge", key, from: before, to: point, tone: "changed", title: text });
      features.push({ kind: "point", key, point: before, tone: "removed", role: "destination", dashed: true, title: text });
      features.push({ kind: "point", key, point, tone: "changed", role: "destination", title: text });
    } else if (change.status === "unchanged") {
      features.push({ kind: "point", key, point, tone: "target", role: "destination", title: text });
    } else {
      const tone = change.status === "moved" ? "changed" : change.status;
      features.push({ kind: "point", key, point, tone, role: "destination", dashed: tone === "removed", title: text });
    }
  });
  const changed = new Set(changes.flatMap((change, index) => change.status === "unchanged" ? [] : [String(index)]));
  const anchors = changed.size ? features.filter(feature => changed.has(feature.key)) : features;
  return { features, anchors, selected: selected === undefined ? undefined : String(selected) };
}
