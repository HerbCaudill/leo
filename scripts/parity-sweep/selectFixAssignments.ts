export type FixTarget = "legacy" | "new-app"

/** A lane a fix agent can prepare and run targeted parity checks on. */
export type FixLane = {
  /** App to exercise on this lane. */
  target: FixTarget
  /** e2e lane name. */
  lane: string
  /** HTTPS port for the agent's parity app server. */
  port: number
}

/** A route's failing claims, from its review record. */
export type RouteFailures = {
  /** App that recorded these failures. */
  target: FixTarget
  /** Route key, such as `/administration/people/contacts`. */
  route: string
  /** Review record path under `tests/e2e/coverage/reviews`. */
  reviewFile: string
  /** Failing claims. */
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
  assignedRoutes: Record<FixTarget, Set<string>>
  /** Routes waiting for a shared fixture refresh and the first fresh results. */
  seed?: {
    /** Affected route keys on both targets. */
    routes: string[]
    /** ISO deadline so an abandoned handoff cannot suppress repairs indefinitely. */
    until: string
  }
  /** Whether the sweep is between passes for maintenance. */
  paused?: boolean
  /** Most agents to start at once. Defaults to one per free lane. */
  maxStarts?: number
  /** Dispatch time. */
  now?: Date
}): (FixLane & RouteFailures)[] {
  const pending = input.seed && Date.parse(input.seed.until) > (input.now ?? new Date()).getTime()
  if (pending && input.paused) return []
  const candidates = input.routes
    .filter(route => route.failing > 0)
    .toSorted((a, b) => b.regressed - a.regressed || b.failing - a.failing)
  const taken = new Set(pending ? input.seed?.routes : [])
  // A legacy fix can also repair the same test on the new app.
  const lanes = input.freeLanes.toSorted(
    (a, b) => Number(b.target === "legacy") - Number(a.target === "legacy"),
  )
  return lanes
    .flatMap(lane => {
      const candidate = candidates.find(
        ({ target, route }) =>
          target === lane.target && !taken.has(route) && !input.assignedRoutes[target].has(route),
      )
      if (!candidate) return []
      taken.add(candidate.route)
      return [{ ...lane, ...candidate }]
    })
    .slice(0, input.maxStarts)
}
