/** A board object returned by the managed peer. */
export type BoardRecord = {
  /** Stable object kind. */
  kind: "task" | "project" | "tag" | "bin"
  /** Stable ECHO identifier. */
  id: string
  /** Display title. */
  title: string
  /** Full current description. */
  description?: string
  /** Task or project lifecycle. */
  status?: string
  /** Containing project; null for a standalone task. */
  projectId?: string | null
  /** Containing project summary returned with view rows. */
  project?: { id: string; title: string } | null
  /** Next-steps placement; present when the task is starred. */
  nextStep?: { binId: string; order: number } | null
  /** Whether the task waits behind an earlier step of a sequential project. */
  waiting?: boolean
  /** Instant the task was completed. */
  completedAt?: string | null
  /** Bin display name; bins have no title. */
  name?: string
  /** Optional local date until which a task or project is hidden. */
  hiddenUntil?: string | null
  /** Explicit tag attached to a task. */
  tagId?: string | null
  /** Tag inherited from a project when no explicit tag is set. */
  effectiveTag?: { id: string; name: string } | null
  /** Source identity retained through import and promotion. */
  sourceId?: string | null
  /** Creation receipt identity. */
  creationKey?: string | null
  /** Explicit promotion destination retained on a task tombstone. */
  promotedToProjectId?: string | null
  /** Recurrence rule metadata when a task repeats. */
  recurrence?: { occurrenceKey: string } | null
  /** Whether this is a tombstone. */
  deleted?: boolean
  /** Reference availability. */
  availability?: string
  /** Canonical application URL. */
  url: string
}

/** Managed CLI envelope. */
export type TasksResponse = {
  /** Protocol outcome. */
  status: string
  /** Current serving context. */
  metadata?: { spaceId: string; timezone: string; observedAt: string }
  /** Failure detail for invalid requests. */
  message?: string
  /** Contract read or write result. */
  result?: {
    status?: string
    message?: string
    items?: BoardRecord[]
    continuation?: string | null
    resolution?: string
    records?: BoardRecord[]
    createdIds?: string[]
    affectedIds?: string[]
  }
}

/** Injectable transport; writes always include their original request identity. */
export type TasksRunner = (
  command: string,
  input: Record<string, unknown>,
  requestId?: string,
) => Promise<TasksResponse>

/** Provenance lookup outcome returned by the `resolve` command. */
export type TasksResolveResult =
  | { resolution: "available"; record: BoardRecord }
  | { resolution: "deleted"; record: BoardRecord }
  | { resolution: "unknown"; record: null }

/** Write outcome that callers report rather than hide. */
export type TasksWriteOutcome =
  | { outcome: "saved"; requestId: string; result: NonNullable<TasksResponse["result"]> }
  | {
      outcome: "conflict" | "invalid" | "unavailable"
      requestId: string
      message?: string
      result?: TasksResponse["result"]
    }
  | { outcome: "unconfirmed"; requestId: string; inspection?: unknown }

/** Board client interface shared by the workflows. */
export type TasksClient = {
  /** Explicit enrolled space. */
  spaceId: string
  /** Enumerate every page of a record kind. */
  list: (kind: BoardRecord["kind"]) => Promise<BoardRecord[]>
  /** Read every page of a named view, restarting when the result set changes. */
  view: (name: string, input?: Record<string, unknown>) => Promise<BoardRecord[]>
  /** Get a current exact target. */
  get: (kind: "task" | "project", id: string) => Promise<BoardRecord>
  /** Resolve an import or capture provenance key, following promotions and tombstones. */
  resolve: (sourceId: string) => Promise<TasksResolveResult>
  /** Send a durable write and return its outcome, inspecting uncertain receipts. */
  attempt: (
    command: string,
    input: Record<string, unknown>,
    requestId: string,
  ) => Promise<TasksWriteOutcome>
  /** Send a durable write with immutable identity; throws unless saved. */
  write: (
    command: string,
    input: Record<string, unknown>,
    requestId: string,
  ) => Promise<NonNullable<TasksResponse["result"]>>
}
