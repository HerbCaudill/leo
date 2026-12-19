import { createHash } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { writeTextAtomically } from "../morning-briefing/atomicWrite.ts"
import { formatLocalDate } from "../morning-briefing/date.ts"
import { createTasksClient } from "../tasks-client/createTasksClient.ts"
import { journalFileName } from "../tasks-client/journalFileName.ts"
import type { BoardRecord, TasksClient, TasksWriteOutcome } from "../tasks-client/types.ts"
import type { ReviewAction } from "./types.ts"

/**
 * Apply one review decision to a task: each action as a guarded write with a stable request ID,
 * then a dated `Reviewed` line in its notes, then a fresh read-back that checks every change.
 */
export async function applyReview(
  /** The reviewed task, the actions Herb chose and the note to record. */
  decision: { taskId: string; actions: ReviewAction[]; note: string },
  options: {
    /** Bound Tasks client. */
    client?: TasksClient
    /** Current instant; the review date is its Europe/Madrid calendar date. */
    now?: Date
    /** Journal directory for request identities and their original inputs. */
    statePath?: string
  } = {},
): Promise<ApplyReport> {
  const client = options.client ?? createTasksClient()
  const today = formatLocalDate(options.now ?? new Date(), TIME_ZONE)
  const statePath = options.statePath ?? join(homedir(), ".local/state/tasks-client/review")
  const { taskId, actions } = decision
  const line = `Reviewed ${today}: ${decision.note}`
  let current = await client.get("task", taskId)
  let tombstone: BoardRecord | undefined
  const plan = orderSteps(actions)
  const steps: StepReport[] = []
  // Inputs as sent, aligned with steps, so verification compares against what was asked for.
  const sent: Record<string, unknown>[] = []
  for (const step of plan) {
    const base = `task-review:${taskId}:${stepKey(step, decision.note)}:${today}`
    const path = join(statePath, journalFileName(base))
    const journal = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Journal) : null
    if (journal && (journal.spaceId !== client.spaceId || journal.taskId !== taskId))
      throw new Error(`Review journal binding mismatch for ${base}`)
    if (journal?.state === "saved") {
      steps.push({
        action: step.type,
        requestId: journal.requestId,
        outcome: "saved",
        replayed: true,
      })
      sent.push(journal.input)
      continue
    }
    // A pending request keeps its identity and exact input; only a definite rejection starts anew.
    const attempt = journal?.state === "rejected" ? journal.attempt + 1 : 1
    const requestId = attempt > 1 ? `${base}:${attempt}` : base
    const pending: Journal =
      journal?.state === "pending"
        ? journal
        : {
            spaceId: client.spaceId,
            taskId,
            attempt,
            requestId,
            ...buildWrite(step, current, line, requestId),
            state: "pending",
          }
    writeTextAtomically(path, JSON.stringify(pending))
    const outcome = await client.attempt(pending.command, pending.input, pending.requestId)
    steps.push(reportStep(step.type, outcome))
    sent.push(pending.input)
    if (outcome.outcome === "saved") {
      writeTextAtomically(path, JSON.stringify({ ...pending, state: "saved" }))
      if (step.type === "delete")
        tombstone = outcome.result.records?.find(record => record.id === taskId)
      // Replayed receipts carry historical records, so the next guard comes from a fresh read.
      else current = await client.get("task", taskId)
      continue
    }
    if (outcome.outcome === "conflict" || outcome.outcome === "invalid")
      writeTextAtomically(path, JSON.stringify({ ...pending, state: "rejected" }))
    break
  }
  const state = await readState(client, taskId, tombstone)
  // Steps run in plan order and stop at the first unsaved one.
  const problems = plan.flatMap((step, i) => {
    const done = steps[i]
    if (!done) return [`${step.type} not attempted`]
    if (done.outcome !== "saved")
      return [`${step.type} ${done.outcome}${done.message ? `: ${done.message}` : ""}`]
    return checkState(step, state, sent[i]!, line)
  })
  return {
    taskId,
    link: `https://tasks.herbcaudill.com/?task=${taskId}`,
    today,
    steps,
    state: summarize(state),
    verified: problems.length === 0,
    problems,
  }
}

/** Run placement changes first and finishing moves last; a deleted task gets its note first. */
function orderSteps(
  /** Parsed, checked actions. */
  actions: ReviewAction[],
): Step[] {
  const rank = (action: ReviewAction) => ORDER.indexOf(action.type)
  const sorted = [...actions].sort((a, b) => rank(a) - rank(b))
  const note: Step = { type: "note" }
  return sorted.some(action => action.type === "delete") ? [note, ...sorted] : [...sorted, note]
}

/** Identify a step within one task and day; text-bearing steps include a digest of their text. */
function stepKey(
  /** Planned step. */
  step: Step,
  /** Review note. */
  note: string,
) {
  if (step.type === "retitle") return `retitle-${digest(step.title)}`
  if (step.type === "snooze") return `snooze-${step.date}`
  if (step.type === "note") return `note-${digest(note)}`
  return step.type
}

/** Build the CLI command and input for a step from the freshly observed task. */
function buildWrite(
  /** Planned step. */
  step: Step,
  /** Fresh task record. */
  task: BoardRecord,
  /** Dated review line to append. */
  line: string,
  /** Request ID, reused as the description submission ID. */
  requestId: string,
): { command: string; input: Record<string, unknown> } {
  const taskId = task.id
  // Only these fields are accepted; any other key makes the whole write invalid.
  const expected = [
    {
      kind: "task",
      id: taskId,
      values: {
        title: task.title,
        status: task.status,
        projectId: task.projectId ?? null,
        tagId: task.tagId ?? null,
        hiddenUntil: task.hiddenUntil ?? null,
      },
    },
  ]
  switch (step.type) {
    case "retitle":
      return {
        command: "update-task",
        input: { taskId, changes: { title: step.title }, expected },
      }
    case "to-tasks":
      return {
        command: "reorder-task",
        input: { taskId, projectId: null, status: "open", position: "after", expected },
      }
    case "star":
      return { command: "set-star", input: { taskId, starred: true, expected } }
    case "snooze":
      return { command: "hide-until", input: { taskId, date: step.date, expected } }
    case "complete":
      return task.recurrence
        ? {
            command: "complete-occurrence",
            input: { taskId, occurrenceKey: task.recurrence.occurrenceKey, expected },
          }
        : { command: "complete", input: { taskId, expected } }
    case "delete":
      return { command: "delete-task", input: { taskId, expected } }
    case "note":
      return {
        command: "save-description",
        input: {
          target: "task",
          id: taskId,
          base: task.description ?? "",
          text: appendLine(task.description ?? "", line),
          editorId: "task-review",
          submissionId: requestId,
        },
      }
  }
}

/** Append a review line, keeping consecutive review lines together. */
function appendLine(
  /** Current description. */
  description: string,
  /** Line to add. */
  line: string,
) {
  const trimmed = description.trimEnd()
  if (!trimmed) return line
  const last = trimmed.split("\n").at(-1) ?? ""
  return `${trimmed}${last.startsWith("Reviewed ") ? "\n" : "\n\n"}${line}`
}

/** Read the task back, falling back to the deletion's authoritative tombstone. */
async function readState(
  /** Bound Tasks client. */
  client: TasksClient,
  /** Reviewed task. */
  taskId: string,
  /** Tombstone returned by this run's deletion. */
  tombstone: BoardRecord | undefined,
): Promise<BoardRecord> {
  if (tombstone?.deleted) return tombstone
  try {
    return await client.get("task", taskId)
  } catch (error) {
    if (error instanceof Error && error.message.includes("deleted"))
      return { kind: "task", id: taskId, title: "", url: "", deleted: true }
    throw error
  }
}

/** List differences between the read-back and what a saved step should have produced. */
function checkState(
  /** Saved step. */
  step: Step,
  /** Read-back task. */
  state: BoardRecord,
  /** Input sent for this step. */
  input: Record<string, unknown>,
  /** Dated review line. */
  line: string,
): string[] {
  const deleted = Boolean(state.deleted)
  const ok = (() => {
    switch (step.type) {
      case "retitle":
        return state.title === step.title
      case "to-tasks":
        return state.projectId === null && state.status === "open"
      case "star":
        return Boolean(state.nextStep)
      case "snooze":
        return state.hiddenUntil === step.date
      case "complete":
        // Completing a repeating task's occurrence moves it to its next occurrence.
        return input.occurrenceKey
          ? state.recurrence?.occurrenceKey !== input.occurrenceKey
          : state.status === "done"
      case "delete":
        return deleted
      case "note":
        return deleted || (state.description ?? "").includes(line)
    }
  })()
  return ok ? [] : [`${step.type} saved but the read-back doesn't show it`]
}

/** Report a write outcome without hiding its message or uncertain evidence. */
function reportStep(
  /** Step type. */
  action: Step["type"],
  /** Write outcome. */
  outcome: TasksWriteOutcome,
): StepReport {
  return {
    action,
    requestId: outcome.requestId,
    outcome: outcome.outcome,
    ...("message" in outcome && outcome.message ? { message: outcome.message } : {}),
    ...(outcome.outcome === "unconfirmed" ? { inspection: outcome.inspection ?? null } : {}),
  }
}

/** The fields a reviewer checks after a decision. */
function summarize(
  /** Read-back task. */
  state: BoardRecord,
) {
  if (state.deleted) return { deleted: true }
  return {
    deleted: false,
    title: state.title,
    status: state.status ?? null,
    projectId: state.projectId ?? null,
    starred: Boolean(state.nextStep),
    hiddenUntil: state.hiddenUntil ?? null,
    description: state.description ?? "",
  }
}

/** Short stable digest of free text for request IDs. */
function digest(
  /** Text to identify. */
  text: string,
) {
  return createHash("sha256").update(text).digest("hex").slice(0, 12)
}

// CONSTANTS

const TIME_ZONE = "Europe/Madrid"
const ORDER: ReviewAction["type"][] = [
  "retitle",
  "to-tasks",
  "star",
  "snooze",
  "complete",
  "delete",
]

// TYPES

/** A planned write: one action or the closing note. */
type Step = ReviewAction | { type: "note" }

/** Durable request identity and its exact input. */
type Journal = {
  spaceId: string
  taskId: string
  attempt: number
  requestId: string
  command: string
  input: Record<string, unknown>
  /** pending: sent or about to be sent; saved: confirmed; rejected: definitely not applied. */
  state: "pending" | "saved" | "rejected"
}

/** One step's outcome. */
type StepReport = {
  action: Step["type"]
  requestId: string
  outcome: TasksWriteOutcome["outcome"]
  message?: string
  inspection?: unknown
  /** Confirmed by an earlier run today, so not sent again. */
  replayed?: boolean
}

/** Everything `review:apply` prints. */
export type ApplyReport = {
  taskId: string
  link: string
  today: string
  steps: StepReport[]
  state: ReturnType<typeof summarize>
  verified: boolean
  problems: string[]
}
