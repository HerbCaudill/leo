import type { FollowUp, LiveBookmark, LogEntry, PlatformQueue } from "./types.ts"

/** Reconcile one platform's live list with its review log into what the review still needs. */
export function buildPlatformQueue({
  live,
  entries,
  excluded = new Set(),
  gaps,
  warnings,
}: Options): PlatformQueue {
  const latest = new Map<string, LogEntry>()
  // Re-insert so follow-ups come in the order of each bookmark's latest entry.
  for (const entry of entries ?? []) {
    if (excluded.has(entry.id)) continue
    latest.delete(entry.id)
    latest.set(entry.id, entry)
  }
  const liveIds = live && new Set(live.map(({ id }) => id))
  const followUps = (predicate: (entry: LogEntry) => boolean): FollowUp[] =>
    [...latest.values()].filter(predicate).map(({ id, entry, section }) => ({
      id,
      entry,
      section,
      live: liveIds ? liveIds.has(id) : null,
    }))
  const isLive = (id: string) => liveIds?.has(id) ?? null

  return {
    liveCount: live?.length ?? null,
    undecided:
      live && entries ? live.filter(({ id }) => !excluded.has(id) && !latest.has(id)) : null,
    deferred: followUps(({ status }) => status === "deferred"),
    pendingCaptures: followUps(
      ({ status, capturePending }) => status === "decided" && capturePending,
    ),
    // A decided bookmark that is still live needs removal, unless Herb chose to keep it.
    outstandingRemovals: followUps(
      ({ id, status, kept, removalPending }) =>
        status === "decided" &&
        !kept &&
        (isLive(id) === true || (removalPending && isLive(id) === null)),
    ),
    gaps,
    warnings,
  }
}

/** Sources for one platform; null marks one that couldn't be read. */
type Options = {
  /** Live bookmarks in API order. */
  live: LiveBookmark[] | null
  /** Parsed review log entries, in log order. */
  entries: LogEntry[] | null
  /** IDs outside this review's scope, such as a completed campaign's. */
  excluded?: ReadonlySet<string>
  /** Sources that couldn't be read. */
  gaps: string[]
  /** Log entries that couldn't be keyed. */
  warnings: string[]
}
