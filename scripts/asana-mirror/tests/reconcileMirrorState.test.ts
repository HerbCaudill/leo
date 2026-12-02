import { expect, test } from "vitest"
import { reconcileMirrorState, type ReconcileInput } from "../reconcileMirrorState.ts"

const openBoth: ReconcileInput = {
  asanaDeleted: false,
  asanaCompleted: false,
  asanaAssignedToMe: true,
  tasksDone: false,
  targetKind: "task",
  tasksIsRecurring: false,
  lastAsanaCompleted: false,
  lastAsanaAssignedToMe: true,
  lastTasksDone: false,
}

test("returns noop when both sides agree", () => {
  expect(reconcileMirrorState(openBoth)).toEqual({ kind: "noop" })
  expect(
    reconcileMirrorState({
      ...openBoth,
      asanaCompleted: true,
      tasksDone: true,
      lastAsanaCompleted: true,
      lastTasksDone: true,
    }),
  ).toEqual({ kind: "noop" })
})

test("completes in Tasks when completed, unassigned, or deleted in Asana", () => {
  expect(reconcileMirrorState({ ...openBoth, asanaCompleted: true })).toMatchObject({
    kind: "complete-in-tasks",
  })
  expect(reconcileMirrorState({ ...openBoth, asanaAssignedToMe: false })).toMatchObject({
    kind: "complete-in-tasks",
  })
  expect(
    reconcileMirrorState({
      ...openBoth,
      asanaDeleted: true,
      asanaCompleted: true,
      asanaAssignedToMe: false,
    }),
  ).toMatchObject({ kind: "complete-in-tasks" })
})

test("reopens in Tasks when reopened or reassigned back in Asana", () => {
  expect(
    reconcileMirrorState({
      ...openBoth,
      tasksDone: true,
      lastAsanaCompleted: true,
      lastTasksDone: true,
    }),
  ).toMatchObject({ kind: "reopen-in-tasks" })
  expect(
    reconcileMirrorState({
      ...openBoth,
      tasksDone: true,
      lastAsanaAssignedToMe: false,
      lastTasksDone: true,
    }),
  ).toMatchObject({ kind: "reopen-in-tasks" })
})

test("completes or reopens in Asana when changed in Tasks while still assigned", () => {
  expect(reconcileMirrorState({ ...openBoth, tasksDone: true })).toMatchObject({
    kind: "complete-in-asana",
  })
  expect(
    reconcileMirrorState({
      ...openBoth,
      asanaCompleted: true,
      lastAsanaCompleted: true,
      lastTasksDone: true,
      tasksDone: false,
    }),
  ).toMatchObject({ kind: "reopen-in-asana" })
})

test("does not touch Asana when Tasks reopens an item unassigned or deleted in Asana", () => {
  expect(
    reconcileMirrorState({
      ...openBoth,
      asanaAssignedToMe: false,
      lastAsanaAssignedToMe: false,
      lastTasksDone: true,
      tasksDone: false,
    }),
  ).toEqual({ kind: "noop" })
  expect(
    reconcileMirrorState({
      ...openBoth,
      asanaDeleted: true,
      asanaCompleted: true,
      asanaAssignedToMe: false,
      lastAsanaCompleted: true,
      lastAsanaAssignedToMe: false,
      lastTasksDone: true,
      tasksDone: false,
    }),
  ).toEqual({ kind: "noop" })
})

test("protects promoted projects and recurring tasks from Asana-side status overrides", () => {
  expect(
    reconcileMirrorState({ ...openBoth, targetKind: "project", asanaCompleted: true }),
  ).toMatchObject({ kind: "skip-promoted-project" })
  expect(
    reconcileMirrorState({ ...openBoth, tasksIsRecurring: true, asanaCompleted: true }),
  ).toMatchObject({ kind: "skip-recurring-task" })
  // Completing a promoted project in Tasks still completes the Asana task.
  expect(
    reconcileMirrorState({ ...openBoth, targetKind: "project", tasksDone: true }),
  ).toMatchObject({ kind: "complete-in-asana" })
})

test("avoids flip-flop loops when sides already disagreed on the prior observation", () => {
  expect(
    reconcileMirrorState({
      ...openBoth,
      asanaCompleted: true,
      lastAsanaCompleted: true,
      tasksDone: false,
      lastTasksDone: false,
    }),
  ).toEqual({ kind: "noop" })
})
