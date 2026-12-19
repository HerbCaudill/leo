import { formatLocalDate } from "../morning-briefing/date.ts"
import { createTasksClient } from "../tasks-client/createTasksClient.ts"
import type { BoardRecord, TasksClient } from "../tasks-client/types.ts"
import type { ReviewEntry } from "./types.ts"

/** Read the review scope into one ordered list of unfinished, available tasks with review context. */
export async function loadReview(options: {
  /** Named views in review order; a task seen in several keeps its first view. */
  views: string[]
  /** Bound Tasks client. */
  client?: TasksClient
  /** Current instant, for age and staleness. */
  now?: Date
}) {
  const client = options.client ?? createTasksClient()
  const now = options.now ?? new Date()
  const today = formatLocalDate(now, TIME_ZONE)
  // The peer serializes requests, so concurrent reads only queue up against the transport deadline.
  const rows: { view: string; record: BoardRecord }[] = []
  for (const view of options.views)
    for (const record of await client.view(view)) rows.push({ view, record })
  // Next steps lists each bin before its tasks, so no separate bin read is needed.
  const bins = new Map(
    rows
      .filter(({ record }) => record.kind === "bin")
      .map(({ record }) => [record.id, record.name || null]),
  )
  const seen = new Set<string>()
  const tasks: ReviewEntry[] = []
  for (const { view, record } of rows) {
    if (record.kind !== "task" || seen.has(record.id) || !isAvailable(record)) continue
    seen.add(record.id)
    tasks.push(toEntry(record, view, bins, today))
  }
  return { today, views: options.views, tasks }
}

/** Unfinished work the review can act on now; later sequential steps wait their turn. */
function isAvailable(record: BoardRecord) {
  return record.status !== "done" && !record.waiting && !record.deleted
}

/** Describe one task with the context a reviewer needs before asking Herb anything. */
function toEntry(
  /** Fresh view row. */
  record: BoardRecord,
  /** View the task was first seen in. */
  view: string,
  /** Bin names by ID. */
  bins: Map<string, string | null>,
  /** Today in Europe/Madrid. */
  today: string,
): ReviewEntry {
  const createdOn = formatLocalDate(new Date(ulidTime(record.id)), TIME_ZONE)
  const ageDays = Math.round((Date.parse(today) - Date.parse(createdOn)) / DAY)
  const migrated = MIGRATION_DATES.includes(createdOn)
  const description = record.description ?? ""
  const lastReview = findLastReview(description)
  const staleReasons = [
    ...(ageDays >= STALE_DAYS ? ["older than two weeks"] : []),
    ...(migrated ? ["imported from Google Tasks, so older than its ID shows"] : []),
    ...(lastReview && lastReview.date < today
      ? [`still open since review on ${lastReview.date}`]
      : []),
  ]
  return {
    id: record.id,
    title: record.title,
    view,
    status: record.status ?? null,
    project: record.project?.title ?? null,
    projectId: record.projectId ?? null,
    tag: record.effectiveTag?.name ?? null,
    starred: Boolean(record.nextStep),
    bin: record.nextStep ? (bins.get(record.nextStep.binId) ?? null) : null,
    hiddenUntil: record.hiddenUntil ?? null,
    link: `https://tasks.herbcaudill.com/?task=${record.id}`,
    createdOn,
    ageDays,
    migrated,
    lastReview,
    stale: staleReasons.length > 0,
    staleReasons,
    description,
  }
}

/** Find the most recent dated review line in a description. */
function findLastReview(
  /** Full task description. */
  description: string,
) {
  const matches = [...description.matchAll(/^Reviewed (\d{4}-\d{2}-\d{2}):\s*(.*)$/gm)]
  const last = matches.at(-1)
  return last ? { date: last[1]!, note: last[2]!.trim() } : null
}

/** Decode the millisecond timestamp in a ULID's first ten Crockford base32 characters. */
function ulidTime(
  /** Task ID. */
  id: string,
) {
  return [...id.slice(0, 10).toUpperCase()].reduce(
    (time, char) => time * 32 + ULID_ALPHABET.indexOf(char),
    0,
  )
}

// CONSTANTS

const TIME_ZONE = "Europe/Madrid"
const DAY = 24 * 60 * 60 * 1000
const STALE_DAYS = 14
const ULID_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
/** Tasks created on these dates came from the Google Tasks migration. */
const MIGRATION_DATES = ["2026-09-29", "2026-09-30"]
