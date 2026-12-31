import type { RouteTarget } from "./selectFixAssignments.ts"
import type { FixAssignment, FixThreadSummary } from "./pruneFixWorktrees.ts"

const ACTIVE_STATUSES = new Set(["preparing", "queued", "starting", "running", "waiting"])
/** Statuses that mean the agent stopped on an error, usually T3 or the model rather than the route. */
const FAILED_STATUSES = new Set(["failed", "interrupted"])
const DAY_MS = 24 * 60 * 60 * 1000
/**
 * How long a route rests after an agent. An authoring agent leaves only claims it couldn't write, so
 * that route waits long enough for the others to get their turn.
 */
const REASSIGN_AFTER_MS: Record<RouteTarget, number> = {
  legacy: DAY_MS,
  "new-app": DAY_MS,
  planned: 3 * DAY_MS,
}
/** Failed agents a route may have in its rest period before it waits like any other recent route. */
const MAX_FAILED_AGENTS = 2

/**
 * Routes that shouldn't get a new fix agent: those with an agent running, and those an agent had in
 * its rest period. A route whose recent agents all failed is free again, so a T3 or model error
 * doesn't cost it that time, until it has failed twice.
 */
export function blockedRoutes(input: {
  /** Persisted assignments from `fix-agents.json`. */
  assignments: FixAssignment[]
  /** The project's threads. */
  threads: FixThreadSummary[]
  /** Target whose recent assignments should cool down. Active routes block every target. */
  target?: RouteTarget
  now: Date
}): Set<string> {
  const statuses = new Map(input.threads.map(thread => [thread.threadId, thread.status]))
  const recent = input.assignments.filter(
    assignment =>
      ((assignment.target ?? "new-app") === (input.target ?? "new-app") ||
        !statuses.has(assignment.threadId)) &&
      input.now.getTime() - Date.parse(assignment.startedAt) <
        REASSIGN_AFTER_MS[input.target ?? "new-app"],
  )
  const failed = (assignment: FixAssignment) =>
    FAILED_STATUSES.has(statuses.get(assignment.threadId) ?? "")
  const failures = (route: string) =>
    recent.filter(assignment => assignment.route === route && failed(assignment)).length
  return new Set(
    [
      ...input.assignments.filter(assignment =>
        ACTIVE_STATUSES.has(statuses.get(assignment.threadId) ?? ""),
      ),
      ...recent.filter(
        assignment => !failed(assignment) || failures(assignment.route) >= MAX_FAILED_AGENTS,
      ),
    ].map(assignment => assignment.route),
  )
}
