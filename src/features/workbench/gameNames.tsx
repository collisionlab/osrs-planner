import { useEffect, useMemo, useState } from "react";

/**
 * Names for the ids in transport rows' `Items`, `Varbits` and `VarPlayers` cells, from the service's
 * `/workbench/v1/names`: items by name, vars by RuneLite's gameval constant. The id stays in the tooltip.
 */
export interface GameNames { items: Record<string, string>; varbits: Record<string, string>; varplayers: Record<string, string> }
type Kind = keyof GameNames;

const KINDS: Record<string, Kind> = { Items: "items", Varbits: "varbits", VarPlayers: "varplayers" };
const SINGULAR: Record<Kind, string> = { items: "item", varbits: "varbit", varplayers: "varplayer" };
/**
 * Where ids are in each kind of column. Items: a term of `952=1|1949=1&AXE=1`, where `|` and `&` join
 * terms. Vars: the start of each `;`-separated `<id><check><value>`, where the check is one of
 * `= > < & @` (the plugin's VarRequirementParser), so `4560&1024` is varp 4560 with bit 1024 set.
 */
const ITEM_ID = /(^|[|&;,\s])(\d+)(?=[=<>!|&;,\s]|$)/g;
const VAR_ID = /(^|;)(\d+)(?=[=<>&@])/g;
const pattern = (kind: Kind) => kind === "items" ? ITEM_ID : VAR_ID;

/** The kind of id a column holds, if any. */
export const kindOf = (field: string): Kind | undefined => KINDS[field];

/** The ids in a cell, if its column holds them. */
export function idsIn(field: string, text: string | undefined): number[] {
  const kind = kindOf(field);
  if (!kind || !text) return [];
  return [...text.matchAll(pattern(kind))].map(match => Number(match[2]));
}

export type Part = string | { id: number; name: string; title: string };

/** A cell split into text and named ids; an id nothing names stays as text. */
export function nameParts(field: string, text: string, names?: GameNames): Part[] {
  const kind = kindOf(field);
  if (!kind || !names) return [text];
  const parts: Part[] = [];
  let at = 0;
  for (const match of text.matchAll(pattern(kind))) {
    const start = match.index! + match[1].length;
    const name = names[kind][match[2]];
    if (!name) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push({ id: Number(match[2]), name, title: `${SINGULAR[kind]} ${match[2]}` });
    at = start + match[2].length;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/** A cell's text with its ids shown by name. */
export function Named({ field, text, names }: { field: string; text: string; names?: GameNames }) {
  return <>{nameParts(field, text, names).map((part, i) => typeof part === "string" ? part
    : <abbr key={i} className="wb-named" title={part.title}>{part.name}</abbr>)}</>;
}

const cache = new Map<string, Promise<GameNames>>();

function load(ids: Record<Kind, number[]>): Promise<GameNames> {
  const query = (Object.keys(ids) as Kind[]).filter(kind => ids[kind].length)
    .map(kind => `${kind}=${ids[kind].join(",")}`).join("&");
  if (!cache.has(query)) {
    cache.set(query, fetch(`/api/workbench/v1/names?${query}`).then(response => {
      if (!response.ok) throw new Error(`The names service answered ${response.status}.`);
      return response.json() as Promise<GameNames>;
    }).catch(error => { cache.delete(query); throw error; }));
  }
  return cache.get(query)!;
}

/** At most this many ids of a kind a request, as the service allows. */
const MAX_NAMES = 200;

/** Names for every id in these rows' fields; undefined until loaded, and if loading fails (ids stay). */
export function useGameNames(rows: Array<Record<string, string | undefined>>): GameNames | undefined {
  const key = useMemo(() => {
    const ids: Record<Kind, Set<number>> = { items: new Set(), varbits: new Set(), varplayers: new Set() };
    for (const fields of rows) {
      for (const [field, text] of Object.entries(fields)) {
        const kind = kindOf(field);
        if (kind) idsIn(field, text).forEach(id => ids[kind].add(id));
      }
    }
    return JSON.stringify(Object.fromEntries(Object.entries(ids).map(([kind, set]) => [kind, [...set].sort((a, b) => a - b).slice(0, MAX_NAMES)])));
  }, [rows]);
  const [names, setNames] = useState<GameNames>();
  useEffect(() => {
    const ids = JSON.parse(key) as Record<Kind, number[]>;
    if (!Object.values(ids).some(list => list.length)) { setNames(undefined); return; }
    let live = true;
    load(ids).then(loaded => { if (live) setNames(loaded); }, () => {});
    return () => { live = false; };
  }, [key]);
  return names;
}
