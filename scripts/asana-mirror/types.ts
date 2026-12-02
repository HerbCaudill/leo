/** Normalized Asana task fields used by the mirror. */
export type AsanaMirrorTask = {
  /** Stable Asana global ID. */
  gid: string
  /** Task title in Asana. */
  name: string
  /** Plain-text task notes in Asana. */
  notes: string
  /** Whether the task is completed in Asana. */
  completed: boolean
  /** Current assignee GID, or null when unassigned. */
  assigneeGid: string | null
  /** Optional due date as YYYY-MM-DD. */
  dueOn: string | null
  /** Optional start date as YYYY-MM-DD. */
  startOn: string | null
  /** Names of Asana projects containing this task. */
  projects: readonly string[]
  /** Parent task name when this task is a subtask. */
  parentName: string | null
  /** Canonical Asana task link. */
  permalinkUrl: string
}

/** Authenticated user info returned by Asana. */
export type AsanaCurrentUser = {
  /** Current user's Asana GID. */
  gid: string
  /** Workspaces accessible to the user. */
  workspaces: readonly { gid: string }[]
}

/** Minimal Asana REST client boundary used by the mirror. */
export type AsanaClient = {
  /** Fetch the authenticated user's GID and workspaces. */
  getCurrentUser: () => Promise<AsanaCurrentUser>
  /** List all open tasks assigned to the authenticated user in one workspace. */
  listAssignedOpenTasks: (workspaceGid: string) => Promise<AsanaMirrorTask[]>
  /** Fetch a single task by GID, returning null only when Asana returns 404. */
  getTask: (gid: string) => Promise<AsanaMirrorTask | null>
  /** Mark a task completed or incomplete in Asana. */
  setCompleted: (gid: string, completed: boolean) => Promise<AsanaMirrorTask>
}

/** Stable Tasks destination linked to one Asana task. */
export type MirrorTarget = {
  /** Target object kind; starts as task and may follow promotion to project. */
  kind: "task" | "project"
  /** Stable ECHO object ID. */
  id: string
}

/** Unconfirmed Tasks write retained across retries so it is inspected, not blindly replayed. */
export type PendingTasksOp = {
  /** Managed Tasks command name. */
  command: "complete" | "reopen-task" | "hide-until"
  /** Exact input payload dispatched for this request. */
  input: Record<string, unknown>
  /** Stable request ID passed to `--request-id`. */
  requestId: string
}

/** Persisted per-task mirror state used for idempotent creation and two-way completion sync. */
export type MirrorEntry = {
  /** Asana task GID. */
  asanaGid: string
  /** Stable capture event key (`asana:<gid>`). */
  eventKey: string
  /** Provenance key stored by Tasks (`capture:asana:<gid>`). */
  sourceId: string
  /** Immutable original title passed to `capture`, retained for safe retry recovery. */
  captureTitle: string
  /** Linked Tasks record once capture or resolution succeeds. */
  target?: MirrorTarget
  /** Whether the initial Asana metadata/notes description has been written. */
  descriptionSaved: boolean
  /** Whether the initial future `start_on` hide check has been applied. */
  initialHideApplied: boolean
  /** Whether the mirrored task was deleted in Tasks (tombstone respected forever). */
  deletedInTasks: boolean
  /** Last observed Asana completion flag. */
  lastAsanaCompleted: boolean
  /** Last observed whether Asana assigned the task to Herb. */
  lastAsanaAssignedToMe: boolean
  /** Last observed Tasks done state. */
  lastTasksDone: boolean
  /** Monotonic counter for deterministic state-transition request IDs. */
  transitionSeq: number
  /** Present only when a prior Tasks write exited with an uncertain outcome. */
  pendingTasksOp?: PendingTasksOp
}

/** Complete mirror state file persisted on disk. */
export type MirrorState = {
  /** Schema version. */
  version: 1
  /** Bound Tasks space ID. */
  spaceId: string
  /** Authenticated Asana user GID. */
  meGid: string
  /** Tracked Asana tasks keyed by Asana GID. */
  entries: Record<string, MirrorEntry>
}

/** Category of one action taken or planned during a mirror pass. */
export type MirrorActionKind =
  | "adopt-existing"
  | "create-in-tasks"
  | "hide-in-tasks"
  | "complete-in-tasks"
  | "reopen-in-tasks"
  | "complete-in-asana"
  | "reopen-in-asana"
  | "mark-deleted-in-tasks"
  | "skip-promoted-project"
  | "skip-recurring-task"

/** Structured record of one action performed (or planned during `--dry-run`). */
export type MirrorAction = {
  /** Action type. */
  kind: MirrorActionKind
  /** Asana task GID. */
  asanaGid: string
  /** Display title for logs. */
  title: string
  /** Short human-readable explanation. */
  detail: string
}

/** Summary returned by one mirror sync pass. */
export type MirrorRunResult = {
  /** Whether writes were skipped. */
  dryRun: boolean
  /** Local Europe/Madrid date used for start-date deferral checks. */
  today: string
  /** Count of open Asana tasks assigned to Herb observed in this run. */
  openAssignedCount: number
  /** Count of tracked entries in state after this run. */
  trackedCount: number
  /** Actions applied or planned during this run. */
  actions: MirrorAction[]
  /** Per-task errors encountered without aborting unrelated tasks. */
  errors: string[]
}
