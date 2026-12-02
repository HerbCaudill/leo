import { existsSync, readFileSync } from "node:fs"
import { writeTextAtomically } from "../morning-briefing/atomicWrite.ts"
import { formatLocalDate } from "../morning-briefing/date.ts"
import { createTasksClient } from "../tasks-client/createTasksClient.ts"
import { saveDescription } from "../tasks-client/saveDescription.ts"
import type { BoardRecord, TasksClient } from "../tasks-client/types.ts"
import {
  ASANA_MIRROR_DESCRIPTIONS_PATH,
  ASANA_MIRROR_STATE_PATH,
  TASKS_TIMEZONE,
} from "./constants.ts"
import { createAsanaClient } from "./createAsanaClient.ts"
import { formatMirrorDescription } from "./formatMirrorDescription.ts"
import { reconcileMirrorState } from "./reconcileMirrorState.ts"
import type {
  AsanaClient,
  AsanaMirrorTask,
  MirrorAction,
  MirrorEntry,
  MirrorRunResult,
  MirrorState,
  MirrorTarget,
  PendingTasksOp,
} from "./types.ts"

/** Mirror open Asana tasks assigned to Herb into Tasks Inbox and sync completions two-way. */
export async function syncAsanaMirror(
  /** Optional clients, paths, date, and dry-run toggle. */
  options: SyncAsanaMirrorOptions = {},
): Promise<MirrorRunResult> {
  const dryRun = options.dryRun ?? false
  const today = options.today ?? formatLocalDate(new Date(), TASKS_TIMEZONE)
  const statePath = options.statePath ?? ASANA_MIRROR_STATE_PATH
  const descriptionsPath = options.descriptionsPath ?? ASANA_MIRROR_DESCRIPTIONS_PATH
  const asana = options.asana ?? createAsanaClient()
  const tasks = options.tasks ?? createTasksClient()

  const me = await asana.getCurrentUser()
  const state = loadMirrorState(statePath, tasks.spaceId, me.gid)

  const openLists = await Promise.all(
    me.workspaces.map(workspace => asana.listAssignedOpenTasks(workspace.gid)),
  )
  const openByGid = new Map<string, AsanaMirrorTask>()
  for (const task of openLists.flat()) openByGid.set(task.gid, task)

  // Query Tasks sequentially so concurrent calls do not share the peer's serialized timeout budget.
  const boardTasks = await tasks.list("task")
  const boardProjects = await tasks.list("project")
  const bySourceId = new Map<string, BoardRecord>()
  const byTargetKey = new Map<string, BoardRecord>()
  for (const record of [...boardTasks, ...boardProjects]) {
    if (record.sourceId) bySourceId.set(record.sourceId, record)
    byTargetKey.set(targetKey(record.kind as "task" | "project", record.id), record)
  }

  const actions: MirrorAction[] = []
  const errors: string[] = []
  const handledThisRun = new Set<string>()

  const persistState = () => {
    if (!dryRun) writeTextAtomically(statePath, `${JSON.stringify(state, null, 2)}\n`)
  }

  // 1. Handle open assigned Asana tasks that are not yet tracked in state.
  for (const task of openByGid.values()) {
    if (state.entries[task.gid]) continue
    handledThisRun.add(task.gid)
    try {
      await handleUntrackedOpenTask({
        task,
        state,
        tasks,
        bySourceId,
        today,
        dryRun,
        descriptionsPath,
        actions,
        persistState,
      })
    } catch (error) {
      errors.push(`Asana ${task.gid} (${task.name.trim() || "untitled"}): ${errorMessage(error)}`)
    }
  }

  // 2. Reconcile every previously tracked Asana task.
  for (const entry of Object.values(state.entries)) {
    if (handledThisRun.has(entry.asanaGid)) continue
    try {
      await reconcileTrackedEntry({
        entry,
        meGid: me.gid,
        openByGid,
        bySourceId,
        byTargetKey,
        asana,
        tasks,
        today,
        dryRun,
        descriptionsPath,
        actions,
        persistState,
      })
    } catch (error) {
      errors.push(`Asana ${entry.asanaGid} (${entry.captureTitle}): ${errorMessage(error)}`)
    }
  }

  return {
    dryRun,
    today,
    openAssignedCount: openByGid.size,
    trackedCount: Object.keys(state.entries).length,
    actions,
    errors,
  }
}

/** Capture, adopt, or respect a deleted tombstone for an untracked open Asana task. */
async function handleUntrackedOpenTask(
  /** Task context and board dependencies. */
  args: {
    task: AsanaMirrorTask
    state: MirrorState
    tasks: TasksClient
    bySourceId: Map<string, BoardRecord>
    today: string
    dryRun: boolean
    descriptionsPath: string
    actions: MirrorAction[]
    persistState: () => void
  },
): Promise<void> {
  const { task, state, tasks, bySourceId, today, dryRun, descriptionsPath, actions, persistState } =
    args
  const eventKey = `asana:${task.gid}`
  const sourceId = `capture:${eventKey}`
  const captureTitle = task.name.trim() || `Asana task ${task.gid}`

  const existing = bySourceId.get(sourceId)
  const resolved = existing
    ? ({ resolution: "available", record: existing } as const)
    : await tasks.resolve(sourceId)

  if (resolved.resolution === "deleted") {
    actions.push({
      kind: "mark-deleted-in-tasks",
      asanaGid: task.gid,
      title: captureTitle,
      detail: "Existing Tasks tombstone found; leaving deleted and untouched",
    })
    if (dryRun) return
    state.entries[task.gid] = {
      asanaGid: task.gid,
      eventKey,
      sourceId,
      captureTitle,
      descriptionSaved: true,
      initialHideApplied: true,
      deletedInTasks: true,
      lastAsanaCompleted: false,
      lastAsanaAssignedToMe: true,
      lastTasksDone: false,
      transitionSeq: 0,
    }
    persistState()
    return
  }

  if (resolved.resolution === "available") {
    const target = toMirrorTarget(resolved.record)
    actions.push({
      kind: "adopt-existing",
      asanaGid: task.gid,
      title: resolved.record.title,
      detail: `Adopted existing Tasks ${target.kind} ${target.id}`,
    })
    if (dryRun) return
    state.entries[task.gid] = {
      asanaGid: task.gid,
      eventKey,
      sourceId,
      captureTitle,
      target,
      descriptionSaved: true,
      initialHideApplied: true,
      deletedInTasks: false,
      lastAsanaCompleted: false,
      lastAsanaAssignedToMe: true,
      lastTasksDone: resolved.record.status === "done",
      transitionSeq: 0,
    }
    persistState()
    return
  }

  actions.push({
    kind: "create-in-tasks",
    asanaGid: task.gid,
    title: captureTitle,
    detail: task.projects.length
      ? `Capture in Inbox from Asana project ${task.projects.join(", ")}`
      : task.parentName
        ? `Capture in Inbox from Asana subtask of ${task.parentName}`
        : "Capture in Inbox from Asana",
  })
  const shouldHide = Boolean(task.startOn && task.startOn > today)
  if (shouldHide)
    actions.push({
      kind: "hide-in-tasks",
      asanaGid: task.gid,
      title: captureTitle,
      detail: `Hide until future start date ${task.startOn}`,
    })
  if (dryRun) return

  const entry: MirrorEntry = {
    asanaGid: task.gid,
    eventKey,
    sourceId,
    captureTitle,
    descriptionSaved: false,
    initialHideApplied: false,
    deletedInTasks: false,
    lastAsanaCompleted: false,
    lastAsanaAssignedToMe: true,
    lastTasksDone: false,
    transitionSeq: 0,
  }
  state.entries[task.gid] = entry
  persistState()

  await finishMirrorCreation({
    entry,
    task,
    tasks,
    today,
    descriptionsPath,
    persistState,
  })
}

/** Resume or complete capture, initial description, and initial start-date hide for one entry. */
async function finishMirrorCreation(
  /** Entry, source Asana task, and write dependencies. */
  args: {
    entry: MirrorEntry
    task: AsanaMirrorTask
    tasks: TasksClient
    today: string
    descriptionsPath: string
    persistState: () => void
  },
): Promise<BoardRecord | null> {
  const { entry, task, tasks, today, descriptionsPath, persistState } = args
  let record: BoardRecord | undefined

  if (!entry.target) {
    const resolved = await tasks.resolve(entry.sourceId)
    if (resolved.resolution === "deleted") {
      entry.deletedInTasks = true
      entry.descriptionSaved = true
      entry.initialHideApplied = true
      persistState()
      return null
    }
    if (resolved.resolution === "available") {
      record = resolved.record
      entry.target = toMirrorTarget(record)
      persistState()
    } else {
      const result = await tasks.write(
        "capture",
        { title: entry.captureTitle, eventKey: entry.eventKey },
        entry.eventKey,
      )
      const created = result.records?.find(
        item =>
          item.kind === "task" &&
          item.creationKey === entry.sourceId &&
          result.createdIds?.includes(item.id),
      )
      if (!created) throw new Error(`Capture identity was not established for ${entry.eventKey}`)
      record = created
      entry.target = toMirrorTarget(created)
      persistState()
    }
  }

  if (!entry.descriptionSaved) {
    const fresh = record ?? (await tasks.get(entry.target.kind, entry.target.id))
    const description = formatMirrorDescription(task)
    await saveDescription(
      {
        record: fresh,
        text: description,
        eventKey: `asana-mirror-desc:${entry.asanaGid}`,
        statePath: descriptionsPath,
      },
      tasks,
    )
    record = await tasks.get(entry.target.kind, entry.target.id)
    entry.descriptionSaved = true
    persistState()
  }

  if (!entry.initialHideApplied) {
    const fresh = record ?? (await tasks.get(entry.target.kind, entry.target.id))
    if (
      fresh.kind === "task" &&
      fresh.status !== "done" &&
      !fresh.hiddenUntil &&
      task.startOn &&
      task.startOn > today
    ) {
      await dispatchTrackedTasksOp({
        entry,
        tasks,
        command: "hide-until",
        input: { taskId: fresh.id, date: task.startOn },
        requestId: `asana-mirror-hide:${entry.asanaGid}`,
        persistState,
      })
    }
    entry.initialHideApplied = true
    persistState()
  }

  return record ?? null
}

/** Reconcile one tracked mirror entry across Asana and Tasks. */
async function reconcileTrackedEntry(
  /** Entry state, snapshots, and clients. */
  args: {
    entry: MirrorEntry
    meGid: string
    openByGid: Map<string, AsanaMirrorTask>
    bySourceId: Map<string, BoardRecord>
    byTargetKey: Map<string, BoardRecord>
    asana: AsanaClient
    tasks: TasksClient
    today: string
    dryRun: boolean
    descriptionsPath: string
    actions: MirrorAction[]
    persistState: () => void
  },
): Promise<void> {
  const {
    entry,
    meGid,
    openByGid,
    bySourceId,
    byTargetKey,
    asana,
    tasks,
    today,
    dryRun,
    descriptionsPath,
    actions,
    persistState,
  } = args

  if (entry.deletedInTasks) return

  if (entry.pendingTasksOp)
    throw new Error(
      `Uncertain prior Tasks write ${entry.pendingTasksOp.requestId} (${entry.pendingTasksOp.command}); inspect before resuming`,
    )

  // Resume an interrupted creation pass before reconciling two-way completion state.
  if (!entry.target || !entry.descriptionSaved || !entry.initialHideApplied) {
    const sourceTask = openByGid.get(entry.asanaGid) ?? (await asana.getTask(entry.asanaGid))
    if (!sourceTask) {
      if (!entry.target) {
        entry.lastAsanaCompleted = true
        entry.lastAsanaAssignedToMe = false
        entry.descriptionSaved = true
        entry.initialHideApplied = true
        persistState()
        return
      }
      entry.descriptionSaved = true
      entry.initialHideApplied = true
      persistState()
    } else if (!dryRun) {
      const finished = await finishMirrorCreation({
        entry,
        task: sourceTask,
        tasks,
        today,
        descriptionsPath,
        persistState,
      })
      if (!finished && entry.deletedInTasks) return
      if (finished) bySourceId.set(entry.sourceId, finished)
    } else {
      if (!entry.target)
        actions.push({
          kind: "create-in-tasks",
          asanaGid: entry.asanaGid,
          title: entry.captureTitle,
          detail: "Resume incomplete capture in Tasks Inbox",
        })
      return
    }
  }

  const record = await resolveCurrentTasksRecord(entry, bySourceId, byTargetKey, tasks)
  if (record === "deleted") {
    actions.push({
      kind: "mark-deleted-in-tasks",
      asanaGid: entry.asanaGid,
      title: entry.captureTitle,
      detail: "Mirrored item was deleted in Tasks; leaving Asana untouched",
    })
    if (!dryRun) {
      entry.deletedInTasks = true
      persistState()
    }
    return
  }

  const resolvedTarget = toMirrorTarget(record)
  if (
    !dryRun &&
    (entry.target?.kind !== resolvedTarget.kind || entry.target?.id !== resolvedTarget.id)
  ) {
    entry.target = resolvedTarget
    persistState()
  }

  const tasksDone = record.status === "done"
  const openTask = openByGid.get(entry.asanaGid)

  // Steady-state shortcut: already closed on both sides, still done in Tasks, and not open in Asana.
  if (
    !openTask &&
    entry.lastTasksDone &&
    tasksDone &&
    (entry.lastAsanaCompleted || !entry.lastAsanaAssignedToMe)
  )
    return

  let asanaDeleted = false
  let asanaCompleted = false
  let asanaAssignedToMe = true
  if (!openTask) {
    const fetched = await asana.getTask(entry.asanaGid)
    if (!fetched) {
      asanaDeleted = true
      asanaCompleted = true
      asanaAssignedToMe = false
    } else {
      asanaCompleted = fetched.completed
      asanaAssignedToMe = fetched.assigneeGid === meGid
    }
  }

  const decision = reconcileMirrorState({
    asanaDeleted,
    asanaCompleted,
    asanaAssignedToMe,
    tasksDone,
    targetKind: resolvedTarget.kind,
    tasksIsRecurring: record.recurrence != null,
    lastAsanaCompleted: entry.lastAsanaCompleted,
    lastAsanaAssignedToMe: entry.lastAsanaAssignedToMe,
    lastTasksDone: entry.lastTasksDone,
  })

  if (decision.kind === "noop") {
    if (
      !dryRun &&
      (entry.lastAsanaCompleted !== asanaCompleted ||
        entry.lastAsanaAssignedToMe !== asanaAssignedToMe ||
        entry.lastTasksDone !== tasksDone)
    ) {
      entry.lastAsanaCompleted = asanaCompleted
      entry.lastAsanaAssignedToMe = asanaAssignedToMe
      entry.lastTasksDone = tasksDone
      persistState()
    }
    return
  }

  if (decision.kind === "skip-promoted-project" || decision.kind === "skip-recurring-task") {
    actions.push({
      kind: decision.kind,
      asanaGid: entry.asanaGid,
      title: record.title,
      detail: decision.reason,
    })
    if (!dryRun) {
      entry.lastAsanaCompleted = asanaCompleted
      entry.lastAsanaAssignedToMe = asanaAssignedToMe
      entry.lastTasksDone = tasksDone
      persistState()
    }
    return
  }

  actions.push({
    kind: decision.kind,
    asanaGid: entry.asanaGid,
    title: record.title,
    detail: decision.reason,
  })
  if (dryRun) return

  if (decision.kind === "complete-in-tasks") {
    await dispatchTrackedTasksOp({
      entry,
      tasks,
      command: "complete",
      input: {
        taskId: record.id,
        ...(record.status
          ? { expected: [{ kind: "task", id: record.id, values: { status: record.status } }] }
          : {}),
      },
      persistState,
    })
    entry.lastAsanaCompleted = asanaCompleted
    entry.lastAsanaAssignedToMe = asanaAssignedToMe
    entry.lastTasksDone = true
    persistState()
    return
  }

  if (decision.kind === "reopen-in-tasks") {
    await dispatchTrackedTasksOp({
      entry,
      tasks,
      command: "reopen-task",
      input: {
        taskId: record.id,
        expected: [{ kind: "task", id: record.id, values: { status: "done" } }],
      },
      persistState,
    })
    entry.lastAsanaCompleted = false
    entry.lastAsanaAssignedToMe = true
    entry.lastTasksDone = false
    persistState()
    return
  }

  if (decision.kind === "complete-in-asana") {
    await asana.setCompleted(entry.asanaGid, true)
    entry.lastAsanaCompleted = true
    entry.lastAsanaAssignedToMe = asanaAssignedToMe
    entry.lastTasksDone = true
    persistState()
    return
  }

  if (decision.kind === "reopen-in-asana") {
    await asana.setCompleted(entry.asanaGid, false)
    entry.lastAsanaCompleted = false
    entry.lastAsanaAssignedToMe = asanaAssignedToMe
    entry.lastTasksDone = false
    persistState()
  }
}

/** Find the current Tasks record for an entry, falling back to `resolve` for promotions/tombstones. */
async function resolveCurrentTasksRecord(
  /** Tracked mirror entry. */
  entry: MirrorEntry,
  /** Current board records indexed by `sourceId`. */
  bySourceId: Map<string, BoardRecord>,
  /** Current board records indexed by `kind:id`. */
  byTargetKey: Map<string, BoardRecord>,
  /** Tasks board client. */
  tasks: TasksClient,
): Promise<BoardRecord | "deleted"> {
  const fromSource = bySourceId.get(entry.sourceId)
  if (fromSource) return fromSource
  if (entry.target) {
    const fromTarget = byTargetKey.get(targetKey(entry.target.kind, entry.target.id))
    if (fromTarget) return fromTarget
  }
  const resolved = await tasks.resolve(entry.sourceId)
  if (resolved.resolution === "deleted") return "deleted"
  if (resolved.resolution === "available") return resolved.record
  throw new Error(`Mirrored Tasks item for ${entry.sourceId} is missing without a tombstone`)
}

/** Persist a deterministic Tasks write intent before dispatch and retain it if the outcome is uncertain. */
async function dispatchTrackedTasksOp(
  /** Entry, client, command payload, and persistence hook. */
  args: {
    entry: MirrorEntry
    tasks: TasksClient
    command: PendingTasksOp["command"]
    input: Record<string, unknown>
    requestId?: string
    persistState: () => void
  },
): Promise<void> {
  const { entry, tasks, command, input, persistState } = args
  let requestId = args.requestId
  if (!requestId) {
    entry.transitionSeq += 1
    requestId = `asana-mirror:${entry.asanaGid}:${command}:${entry.transitionSeq}`
  }
  entry.pendingTasksOp = { command, input, requestId }
  persistState()
  try {
    await tasks.write(command, input, requestId)
    delete entry.pendingTasksOp
  } catch (error) {
    if (isDefiniteTasksRejection(error)) {
      delete entry.pendingTasksOp
      persistState()
    }
    throw error
  }
}

/** Distinguish pre-mutation Tasks rejections from uncertain outcomes that require inspection. */
function isDefiniteTasksRejection(
  /** Error thrown by `TasksClient.write`. */
  error: unknown,
): boolean {
  const message = errorMessage(error)
  return (
    message.includes("before write") ||
    message.startsWith("Tasks conflict;") ||
    message.startsWith("Tasks invalid;") ||
    message.startsWith("Tasks unavailable;")
  )
}

/** Load persisted mirror state or create an empty v1 structure bound to the active space. */
function loadMirrorState(
  /** State JSON file path. */
  statePath: string,
  /** Bound Tasks space ID. */
  spaceId: string,
  /** Authenticated Asana user GID. */
  meGid: string,
): MirrorState {
  if (!existsSync(statePath)) return { version: 1, spaceId, meGid, entries: {} }
  const parsed = JSON.parse(readFileSync(statePath, "utf8")) as MirrorState
  if (parsed.version !== 1) throw new Error(`Unsupported Asana mirror state version`)
  if (parsed.spaceId !== spaceId)
    throw new Error(`Asana mirror state space ${parsed.spaceId} does not match ${spaceId}`)
  return { ...parsed, meGid }
}

/** Extract a task or project target reference from a board record. */
function toMirrorTarget(
  /** Board record returned by Tasks. */
  record: BoardRecord,
): MirrorTarget {
  if (record.kind !== "task" && record.kind !== "project")
    throw new Error(`Unexpected Tasks mirror target kind: ${record.kind}`)
  return { kind: record.kind, id: record.id }
}

/** Build a stable map key for a Tasks target. */
function targetKey(
  /** Record kind. */
  kind: "task" | "project",
  /** Record ID. */
  id: string,
): string {
  return `${kind}:${id}`
}

/** Format an unknown error value into a concise message. */
function errorMessage(
  /** Thrown value. */
  error: unknown,
): string {
  return error instanceof Error ? error.message : String(error)
}

// TYPES

/** Injectable options for `syncAsanaMirror`. */
export type SyncAsanaMirrorOptions = {
  /** Optional Asana API client. */
  asana?: AsanaClient
  /** Optional Tasks board client. */
  tasks?: TasksClient
  /** Optional override for the persisted state JSON file path. */
  statePath?: string
  /** Optional override for the description journal directory. */
  descriptionsPath?: string
  /** Optional YYYY-MM-DD local date override. */
  today?: string
  /** Plan actions without writing to Asana, Tasks, or local state. */
  dryRun?: boolean
}
