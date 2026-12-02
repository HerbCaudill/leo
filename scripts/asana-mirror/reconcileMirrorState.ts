/** Pure two-way completion/reopen decision for one tracked mirrored task. */
export function reconcileMirrorState(
  /** Prior and current observations on both Asana and Tasks. */
  input: ReconcileInput,
): ReconcileDecision {
  const asanaClosed = input.asanaDeleted || input.asanaCompleted || !input.asanaAssignedToMe
  const wasAsanaClosed = input.lastAsanaCompleted || !input.lastAsanaAssignedToMe
  const asanaChanged = asanaClosed !== wasAsanaClosed
  const tasksChanged = input.tasksDone !== input.lastTasksDone

  if (asanaClosed === input.tasksDone) return { kind: "noop" }

  if (asanaChanged && !tasksChanged) {
    if (input.targetKind === "project")
      return {
        kind: "skip-promoted-project",
        reason: asanaClosed
          ? "Asana closed or unassigned, but mirrored task was promoted to a Tasks project"
          : "Asana reopened, but mirrored task was promoted to a Tasks project",
      }
    if (input.tasksIsRecurring)
      return {
        kind: "skip-recurring-task",
        reason: "Mirrored task has a Tasks recurrence rule; skipping status override",
      }
    return asanaClosed
      ? {
          kind: "complete-in-tasks",
          reason: input.asanaDeleted
            ? "Task was deleted in Asana"
            : !input.asanaAssignedToMe
              ? "Task was unassigned in Asana"
              : "Task was completed in Asana",
        }
      : { kind: "reopen-in-tasks", reason: "Task was reopened and assigned in Asana" }
  }

  if (tasksChanged && !asanaChanged) {
    if (input.tasksDone) {
      if (input.asanaDeleted || !input.asanaAssignedToMe || input.asanaCompleted)
        return { kind: "noop" }
      return { kind: "complete-in-asana", reason: "Mirrored item was completed in Tasks" }
    }
    if (input.asanaDeleted || !input.asanaAssignedToMe || !input.asanaCompleted)
      return { kind: "noop" }
    return { kind: "reopen-in-asana", reason: "Mirrored item was reopened in Tasks" }
  }

  // Both sides changed from a previously diverged state: favor Herb's direct action in Tasks
  // only when Asana is still assigned to him, otherwise hold steady without looping.
  if (asanaChanged && tasksChanged) {
    if (input.tasksDone && !input.asanaDeleted && input.asanaAssignedToMe && !input.asanaCompleted)
      return { kind: "complete-in-asana", reason: "Mirrored item was completed in Tasks" }
    if (!input.tasksDone && !input.asanaDeleted && input.asanaAssignedToMe && input.asanaCompleted)
      return { kind: "reopen-in-asana", reason: "Mirrored item was reopened in Tasks" }
  }

  return { kind: "noop" }
}

// TYPES

/** Prior and current observations needed to reconcile one mirrored task. */
export type ReconcileInput = {
  /** Whether the task is deleted (404) in Asana. */
  asanaDeleted: boolean
  /** Current Asana completion status. */
  asanaCompleted: boolean
  /** Whether the Asana task is currently assigned to Herb. */
  asanaAssignedToMe: boolean
  /** Current Tasks done status. */
  tasksDone: boolean
  /** Target kind in Tasks (`task` or promoted `project`). */
  targetKind: "task" | "project"
  /** Whether the Tasks record currently has a recurrence rule. */
  tasksIsRecurring: boolean
  /** Last observed Asana completion status. */
  lastAsanaCompleted: boolean
  /** Last observed Asana assignment to Herb. */
  lastAsanaAssignedToMe: boolean
  /** Last observed Tasks done status. */
  lastTasksDone: boolean
}

/** Deterministic reconciliation action to apply. */
export type ReconcileDecision =
  | { kind: "noop" }
  | { kind: "complete-in-tasks"; reason: string }
  | { kind: "reopen-in-tasks"; reason: string }
  | { kind: "complete-in-asana"; reason: string }
  | { kind: "reopen-in-asana"; reason: string }
  | { kind: "skip-promoted-project"; reason: string }
  | { kind: "skip-recurring-task"; reason: string }
