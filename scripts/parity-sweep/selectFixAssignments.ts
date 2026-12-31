export type FixTarget = "legacy" | "new-app"

/** What an agent does on a route: repair one app's failures, or write tests for planned claims. */
export type RouteTarget = FixTarget | "planned"

/** A lane a fix agent can prepare and run targeted parity checks on. */
export type FixLane = {
  /** App whose failures this lane repairs first. */
  target: FixTarget
  /** e2e lane name. */
  lane: string
  /** HTTPS port for the agent's parity app server. */
  port: number
}

/** The claims on a route that one kind of agent could work on. */
export type RouteWork = {
  /** The kind of work. */
  target: RouteTarget
  /** Route key, such as `/administration/people/contacts`. */
  route: string
  /** Review record under `tests/e2e/coverage/reviews`, or for planned claims the spec in `tests/e2e`. */
  file: string
  /** Failing claims, or planned claims that can be written now. */
  claims: number
  /** Failing claims that passed before, with the same test code: usually one shared cause. */
  regressed: number
}

/**
 * Pair each free lane with an unassigned route: routes with the most regressed claims first, since
 * one fix often restores many of them, then routes with the most failing claims. A lane with nothing
 * to repair writes tests for the route with the most planned claims.
 */
export function selectFixAssignments(input: {
  /** Lanes with no running fix agent. */
  freeLanes: FixLane[]
  /** Every route's failures and planned claims. */
  routes: RouteWork[]
  /** Routes that already have, or recently had, an agent. */
  assignedRoutes: Record<RouteTarget, Set<string>>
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
}): (Omit<FixLane, "target"> & RouteWork)[] {
  const pending = input.seed && Date.parse(input.seed.until) > (input.now ?? new Date()).getTime()
  if (pending && input.paused) return []
  const candidates = input.routes
    .filter(route => route.claims > 0)
    .toSorted((a, b) => b.regressed - a.regressed || b.claims - a.claims)
  const taken = new Set(pending ? input.seed?.routes : [])
  // A legacy fix can also repair the same test on the new app.
  const lanes = input.freeLanes.toSorted(
    (a, b) => Number(b.target === "legacy") - Number(a.target === "legacy"),
  )
  /** Give each lane its best free route, for the kind of work that lane should do. */
  const assign = (
    /** Lanes to fill, in order. */
    lanes: FixLane[],
    /** The kind of work a lane should get. */
    targetOf: (lane: FixLane) => RouteTarget,
  ) =>
    lanes.flatMap(lane => {
      const candidate = candidates.find(
        ({ target, route }) =>
          target === targetOf(lane) &&
          !taken.has(route) &&
          !input.assignedRoutes[target].has(route),
      )
      if (!candidate) return []
      taken.add(candidate.route)
      return [{ ...lane, ...candidate }]
    })
  const repairs = assign(lanes, lane => lane.target)
  const idle = lanes.filter(({ lane }) => !repairs.some(repair => repair.lane === lane))
  return [...repairs, ...assign(idle, () => "planned")].slice(0, input.maxStarts)
}
