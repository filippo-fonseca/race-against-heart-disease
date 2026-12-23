import type { SportBucket } from "../training/types";
import { PlanInputError, type ItemPatch } from "./edit";
import type { Recorded } from "./schedule";
import type { PlanItem } from "./types";

/**
 * Which Strava activities belong to which planned session. Matched by day and
 * sport unless Filippo said otherwise on the session itself. Pure: worked out
 * on every request from the plan and the activities, like everything else.
 */

/** Session id to the ids of its activities, earliest first. Sessions with none are left out. */
export type Links = Map<string, string[]>;

type Linkable = Pick<PlanItem, "id" | "date" | "position" | "sport" | "status" | "stravaPicked" | "stravaRemoved">;

const slot = (x: { date: string; sport: SportBucket }) => `${x.date}|${x.sport}`;

function groupBy<T>(all: T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of all) {
    const g = out.get(key(x));
    if (g) g.push(x);
    else out.set(key(x), [x]);
  }
  return out;
}

/**
 * The match before any edit: a day's sessions and activities of one sport pair
 * up in order. Activities left over join the last session (a ride recorded in
 * two parts); sessions left over share the last activity (a lift and band work
 * recorded as one gym visit).
 */
function inOrder(items: Linkable[], acts: Recorded[]): Links {
  const out: Links = new Map();
  if (acts.length === 0) return out;
  items.forEach((it, i) => {
    const last = i === items.length - 1;
    out.set(it.id, (last && i < acts.length ? acts.slice(i) : [acts[Math.min(i, acts.length - 1)]]).map((a) => a.id));
  });
  return out;
}

export function matchLinks(items: Linkable[], activities: Recorded[]): Links {
  const acts = [...activities].sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start);
  const rank = new Map(acts.map((a, i) => [a.id, i]));
  const actsOf = groupBy(acts, slot);
  const out: Links = new Map();

  // What he picked comes first. A pick deleted from Strava counts for nothing.
  const pickers = new Map<string, Linkable[]>();
  for (const it of items) {
    const picked = it.stravaPicked.filter((id) => rank.has(id));
    if (picked.length === 0) continue;
    out.set(it.id, picked.sort((x, y) => rank.get(x)! - rank.get(y)!));
    for (const id of picked) pickers.set(id, [...(pickers.get(id) ?? []), it]);
  }

  for (const [key, group] of groupBy(items, slot)) {
    const day = actsOf.get(key) ?? [];
    const sorted = group.filter((i) => i.status !== "skipped").sort((x, y) => x.position - y.position);
    const base = inOrder(sorted, day);
    const auto = sorted.filter((i) => !out.has(i.id));
    const used = new Set<string>();
    const short: { it: Linkable; lost: string[] }[] = [];
    for (const it of auto) {
      const wanted = (base.get(it.id) ?? []).filter((id) => !it.stravaRemoved.includes(id));
      const free = wanted.filter((id) => !pickers.has(id));
      if (free.length) {
        out.set(it.id, free);
        for (const id of free) used.add(id);
      } else if (wanted.length && it.stravaRemoved.length === 0) short.push({ it, lost: wanted });
    }
    // Its activity was picked for another session: take one nobody has, or
    // share it when that session is the same day's. One moved to another day is gone.
    // Never after he took something off: removing one must not bring in another.
    for (const { it, lost } of short) {
      const spare = day.find((a) => !pickers.has(a.id) && !used.has(a.id));
      const ids = spare ? [spare.id] : lost.filter((id) => pickers.get(id)!.some((p) => slot(p) === key));
      for (const id of ids) used.add(id);
      if (ids.length) out.set(it.id, ids);
    }
  }
  return out;
}

/** Whether he has changed this session's links himself. */
export const linkedByHand = (item: Pick<PlanItem, "stravaPicked" | "stravaRemoved">) => item.stravaPicked.length > 0 || item.stravaRemoved.length > 0;

/** One edit to a session's links. `set` gives the whole list. */
export type LinkEdit =
  | { kind: "add"; id: string }
  | { kind: "remove"; id: string }
  | { kind: "swap"; from: string; to: string }
  | { kind: "set"; ids: string[] }
  | { kind: "auto" };

/** More than this on one session is a mistake. */
export const MAX_LINKS = 12;

/**
 * What an edit stores. `current` is what the session shows now, so adding to an
 * automatic match keeps what was there. Whatever is taken off is remembered,
 * so matching by itself never brings it back.
 */
export function editLinks(item: Pick<PlanItem, "status" | "stravaPicked" | "stravaRemoved">, current: string[], edit: LinkEdit, known: ReadonlySet<string>): ItemPatch {
  if (edit.kind === "auto") return { stravaPicked: [], stravaRemoved: [] };
  const next =
    edit.kind === "set"
      ? edit.ids
      : edit.kind === "add"
        ? [...current, edit.id]
        : edit.kind === "remove"
          ? current.filter((id) => id !== edit.id)
          : [...current.filter((id) => id !== edit.from), edit.to];
  const ids = [...new Set(next)];
  const missing = ids.find((id) => !known.has(id) && !current.includes(id));
  if (missing) throw new PlanInputError(`No Strava activity in the training window has the id ${missing}. If it was just recorded, sync Strava and try again.`);
  if (ids.length > MAX_LINKS) throw new PlanInputError(`Link at most ${MAX_LINKS} activities to one session.`);
  const taken = [...current, ...(edit.kind === "remove" ? [edit.id] : edit.kind === "swap" ? [edit.from] : [])];
  // An automatic match he only trims stays automatic for whatever else he records.
  const trimmed = item.stravaPicked.length === 0 && ids.every((id) => current.includes(id));
  return {
    stravaPicked: trimmed && ids.length < current.length ? [] : ids,
    stravaRemoved: [...new Set([...item.stravaRemoved, ...taken])].filter((id) => !ids.includes(id)),
    // Linking what he did to a skipped session means he did it after all.
    ...(item.status === "skipped" && ids.length ? { status: null } : {}),
  };
}
