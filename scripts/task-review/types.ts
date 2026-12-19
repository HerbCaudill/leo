/** One task in the review scope, with everything a reviewer needs before asking Herb. */
export type ReviewEntry = {
  /** Stable task ID. */
  id: string
  /** Current title. */
  title: string
  /** First view the task appeared in. */
  view: string
  /** Task lifecycle, such as inbox or open. */
  status: string | null
  /** Containing project title. */
  project: string | null
  /** Containing project ID. */
  projectId: string | null
  /** Effective context name, explicit or inherited. */
  tag: string | null
  /** Whether the task is in Next steps. */
  starred: boolean
  /** Next-steps bin name when starred. */
  bin: string | null
  /** Date until which the task is hidden. */
  hiddenUntil: string | null
  /** Canonical public link. */
  link: string
  /** Creation date in Europe/Madrid, from the ULID. */
  createdOn: string
  /** Whole days since creation. */
  ageDays: number
  /** Created by the Google Tasks migration, so older than its ID shows. */
  migrated: boolean
  /** Last `Reviewed YYYY-MM-DD:` line in the description. */
  lastReview: { date: string; note: string } | null
  /** Whether the task needs the "what has kept you from this?" question. */
  stale: boolean
  /** Why the task is stale. */
  staleReasons: string[]
  /** Full current description. */
  description: string
}

/** One decision applied to a task. */
export type ReviewAction =
  | { type: "complete" }
  | { type: "delete" }
  | { type: "snooze"; date: string }
  | { type: "to-tasks" }
  | { type: "retitle"; title: string }
  | { type: "star" }
