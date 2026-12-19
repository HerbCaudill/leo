import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "vitest"
import { applyReview } from "../applyReview.ts"
import { parseApplyArgs } from "../parseApplyArgs.ts"
import type { BoardRecord, TasksClient, TasksWriteOutcome } from "../../tasks-client/types.ts"

const now = new Date("2026-12-19T09:00:00Z")

test("applies combined actions with reviewed preconditions, appends the dated note and verifies", async () => {
  const board = fakeBoard()
  const report = await applyReview(
    {
      taskId: "t1",
      actions: [{ type: "retitle", title: "Video the faults" }, { type: "star" }],
      note: "first step is the video",
    },
    { client: board.client, now, statePath: stateDir() },
  )
  expect(board.writes.map(write => write.command)).toEqual([
    "update-task",
    "set-star",
    "save-description",
  ])
  expect(board.writes[1]!.input).toEqual({
    taskId: "t1",
    starred: true,
    expected: [
      {
        kind: "task",
        id: "t1",
        values: {
          title: "Video the faults",
          status: "inbox",
          projectId: null,
          tagId: null,
          hiddenUntil: null,
        },
      },
    ],
  })
  expect(board.writes[2]!.input).toMatchObject({
    base: "Call Roca\n\nReviewed 2026-12-10: needs a form.",
    text: "Call Roca\n\nReviewed 2026-12-10: needs a form.\nReviewed 2026-12-19: first step is the video",
  })
  expect(new Set(board.writes.map(write => write.requestId)).size).toBe(3)
  expect(board.writes[1]!.requestId).toBe("task-review:t1:star:2026-12-19")
  expect(report).toMatchObject({
    verified: true,
    problems: [],
    state: { title: "Video the faults", starred: true, status: "open" },
  })
})

test("replays the original request after an uncertain reply instead of writing again", async () => {
  const board = fakeBoard()
  const statePath = stateDir()
  const input = { taskId: "t1", actions: [{ type: "complete" as const }], note: "done" }
  board.next.push({ outcome: "unconfirmed" })
  const first = await applyReview(input, { client: board.client, now, statePath })
  expect(first.verified).toBe(false)
  expect(first.steps).toEqual([
    expect.objectContaining({ action: "complete", outcome: "unconfirmed" }),
  ])
  expect(board.writes.map(write => write.command)).toEqual(["complete"])

  const second = await applyReview(input, { client: board.client, now, statePath })
  expect(board.writes[1]).toEqual(board.writes[0])
  expect(second).toMatchObject({ verified: true, state: { status: "done" } })
})

test("reports a conflict, leaves the notes alone and retries under a new request", async () => {
  const board = fakeBoard()
  const statePath = stateDir()
  const input = { taskId: "t1", actions: [{ type: "to-tasks" as const }], note: "file it" }
  board.next.push({ outcome: "conflict", message: "Reviewed values changed" })
  const first = await applyReview(input, { client: board.client, now, statePath })
  expect(first).toMatchObject({
    verified: false,
    steps: [{ action: "to-tasks", outcome: "conflict", message: "Reviewed values changed" }],
  })
  expect(board.writes.map(write => write.command)).toEqual(["reorder-task"])

  await applyReview(input, { client: board.client, now, statePath })
  expect(board.writes.map(write => write.requestId)).toEqual([
    "task-review:t1:to-tasks:2026-12-19",
    "task-review:t1:to-tasks:2026-12-19:2",
    expect.stringMatching(/^task-review:t1:note-/),
  ])
  expect(board.record).toMatchObject({ status: "open", projectId: null })
})

test("notes a deletion before deleting and verifies the tombstone", async () => {
  const board = fakeBoard()
  const report = await applyReview(
    { taskId: "t1", actions: [{ type: "delete" }], note: "no longer needed" },
    { client: board.client, now, statePath: stateDir() },
  )
  expect(board.writes.map(write => write.command)).toEqual(["save-description", "delete-task"])
  expect(report).toMatchObject({ verified: true, state: { deleted: true } })
})

test("parses combined actions and refuses contradictory or unnoted decisions", () => {
  expect(
    parseApplyArgs(["t1", "retitle", "Call the bank", "star", "--note", "agreed next step"]),
  ).toEqual({
    taskId: "t1",
    actions: [{ type: "retitle", title: "Call the bank" }, { type: "star" }],
    note: "agreed next step",
  })
  expect(parseApplyArgs(["t1", "snooze", "2027-01-05", "--note", "after the holidays"])).toEqual({
    taskId: "t1",
    actions: [{ type: "snooze", date: "2027-01-05" }],
    note: "after the holidays",
  })
  expect(() => parseApplyArgs(["t1", "complete"])).toThrow("--note")
  expect(() => parseApplyArgs(["t1", "snooze", "2027-01-05", "star", "--note", "x"])).toThrow()
  expect(() => parseApplyArgs(["t1", "snooze", "soon", "--note", "x"])).toThrow("YYYY-MM-DD")
  expect(() => parseApplyArgs(["t1", "delete", "star", "--note", "x"])).toThrow()
})

/** A single-task board that applies the review commands the way the peer does. */
function fakeBoard() {
  const record: BoardRecord = {
    kind: "task",
    id: "t1",
    title: "Call Roca",
    description: "Call Roca\n\nReviewed 2026-12-10: needs a form.",
    status: "inbox",
    projectId: null,
    tagId: null,
    hiddenUntil: null,
    nextStep: null,
    recurrence: null,
    deleted: false,
    availability: "available",
    url: "https://tasks.herbcaudill.com/?task=t1",
  }
  const writes: { command: string; input: Record<string, unknown>; requestId: string }[] = []
  const receipts = new Map<string, TasksWriteOutcome>()
  const next: ({ outcome: "unconfirmed" } | { outcome: "conflict"; message: string })[] = []
  /** Mutate the record as the named command would. */
  function apply(command: string, input: Record<string, unknown>) {
    if (command === "update-task") record.title = (input.changes as { title: string }).title
    if (command === "set-star")
      Object.assign(record, { status: "open", nextStep: { binId: "b", order: 0 } })
    if (command === "reorder-task") Object.assign(record, { status: "open", projectId: null })
    if (command === "complete") record.status = "done"
    if (command === "delete-task") record.deleted = true
    if (command === "save-description") record.description = String(input.text)
  }
  const client: Pick<TasksClient, "spaceId" | "get" | "attempt"> = {
    spaceId: "space",
    async get() {
      if (record.deleted) throw new Error("Tasks target deleted")
      return { ...record }
    },
    async attempt(command, input, requestId) {
      writes.push({ command, input, requestId })
      const receipt = receipts.get(requestId)
      if (receipt) return receipt
      const queued = next.shift()
      if (queued?.outcome === "unconfirmed") {
        // The write landed, but the reply was lost.
        apply(command, input)
        receipts.set(requestId, saved(requestId))
        return { outcome: "unconfirmed", requestId }
      }
      if (queued) return { ...queued, requestId }
      apply(command, input)
      const outcome = saved(requestId)
      receipts.set(requestId, outcome)
      return outcome
    },
  }
  /** A saved outcome with an authoritative read-back. */
  function saved(requestId: string): TasksWriteOutcome {
    return {
      outcome: "saved",
      requestId,
      result: { affectedIds: ["t1"], records: [{ ...record }] },
    }
  }
  return { client: client as TasksClient, writes, next, record }
}

/** Fresh isolated journal directory. */
function stateDir() {
  return mkdtempSync(join(tmpdir(), "task-review-"))
}
