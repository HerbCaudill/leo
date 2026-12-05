/** A lane a fix agent can prepare and run targeted parity checks on. */
export type FixLane = {
  /** e2e lane name. */
  lane: string
  /** HTTPS port for the agent's parity app server. */
  port: number
}

/** A route's failing new-app claims, from its review record. */
export type RouteFailures = {
  /** Route key, such as `/administration/people/contacts`. */
  route: string
  /** Review record path under `tests/e2e/coverage/reviews`. */
  reviewFile: string
  /** Failing new-app claims. */
  failing: number
  /** Failing claims that passed before, with the same test code: usually one shared cause. */
  regressed: number
}

/**
 * Pair each free lane with an unassigned route: routes with the most regressed claims first, since
 * one fix often restores many of them, then routes with the most failing claims.
 */
export function selectFixAssignments(input: {
  /** Lanes with no running fix agent. */
  freeLanes: FixLane[]
  /** Every route's failures. */
  routes: RouteFailures[]
  /** Routes that already have, or recently had, an agent. */
  assignedRoutes: Set<string>
}): (FixLane & RouteFailures)[] {
  const candidates = input.routes
    .filter(route => route.failing > 0 && !input.assignedRoutes.has(route.route))
    .toSorted((a, b) => b.regressed - a.regressed || b.failing - a.failing)
  return input.freeLanes.flatMap((lane, index) =>
    candidates[index] ? [{ ...lane, ...candidates[index] }] : [],
  )
}
