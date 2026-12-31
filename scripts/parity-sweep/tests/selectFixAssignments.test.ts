import { describe, expect, test } from "vitest"

import { selectFixAssignments } from "../selectFixAssignments.ts"

const app = "new-app" as const
const lanes = [
  { target: app, lane: "mini-route-check", port: 9445 },
  { target: app, lane: "mini-review", port: 9446 },
]

const routes = [
  { target: app, route: "/tags", file: "tags.json", claims: 12, regressed: 0 },
  { target: app, route: "/contacts", file: "contacts.json", claims: 161, regressed: 0 },
  { target: app, route: "/datatables", file: "datatables.json", claims: 137, regressed: 0 },
  { target: app, route: "/forms", file: "forms.json", claims: 0, regressed: 0 },
]

describe("selectFixAssignments", () => {
  test("gives each free lane the route with the most failing claims", () => {
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes,
        assignedRoutes: { legacy: new Set(), "new-app": new Set(), planned: new Set() },
      }).map(assignment => [assignment.lane, assignment.route]),
    ).toEqual([
      ["mini-route-check", "/contacts"],
      ["mini-review", "/datatables"],
    ])
  })

  test("puts routes whose passing claims broke ahead of routes with more failures", () => {
    const withRegression = [
      ...routes,
      { target: app, route: "/tags/tag", file: "tags-tag.json", claims: 60, regressed: 51 },
    ]
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes: withRegression,
        assignedRoutes: { legacy: new Set(), "new-app": new Set(), planned: new Set() },
      }).map(assignment => assignment.route),
    ).toEqual(["/tags/tag", "/contacts"])
  })

  test("skips routes that already have an agent, and routes with nothing failing", () => {
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes,
        assignedRoutes: {
          legacy: new Set(),
          "new-app": new Set(["/contacts", "/datatables"]),
          planned: new Set(),
        },
      }),
    ).toEqual([
      {
        target: app,
        lane: "mini-route-check",
        port: 9445,
        route: "/tags",
        file: "tags.json",
        claims: 12,
        regressed: 0,
      },
    ])
  })
})

test("reserves the biggest legacy failure for its lane without sending two agents to one route", () => {
  const assignments = selectFixAssignments({
    freeLanes: [...lanes, { lane: "mini", port: 9447, target: "legacy" }],
    routes: [
      ...routes,
      {
        route: "/contacts",
        file: "contacts.json",
        claims: 35,
        regressed: 0,
        target: "legacy",
      },
      { route: "/forms", file: "forms.json", claims: 9, regressed: 0, target: "legacy" },
    ],
    assignedRoutes: { legacy: new Set(), "new-app": new Set(), planned: new Set() },
  })
  expect(assignments.map(({ lane, route }) => [lane, route])).toEqual([
    ["mini", "/contacts"],
    ["mini-route-check", "/datatables"],
    ["mini-review", "/tags"],
  ])
})

test("starts no more than the allowed number of agents, legacy first", () => {
  const assignments = selectFixAssignments({
    freeLanes: [...lanes, { lane: "mini", port: 9447, target: "legacy" }],
    routes: [...routes, { ...routes[1]!, target: "legacy" as const }],
    assignedRoutes: { legacy: new Set(), "new-app": new Set(), planned: new Set() },
    maxStarts: 1,
  })
  expect(assignments.map(({ lane, route }) => [lane, route])).toEqual([["mini", "/contacts"]])
})

test("keeps both targets off stale fixtures until the handoff expires and holds new starts during seeding", () => {
  const input = {
    freeLanes: [...lanes, { lane: "mini", port: 9447, target: "legacy" as const }],
    routes: [...routes, { ...routes[1]!, target: "legacy" as const }],
    assignedRoutes: {
      legacy: new Set<string>(),
      "new-app": new Set<string>(),
      planned: new Set<string>(),
    },
    seed: { routes: ["/contacts"], until: "2026-12-17T14:00:00Z" },
    now: new Date("2026-12-16T15:00:00Z"),
  }
  expect(selectFixAssignments(input).map(a => a.route)).toEqual(["/datatables", "/tags"])
  expect(selectFixAssignments({ ...input, paused: true })).toEqual([])
  expect(selectFixAssignments({ ...input, now: new Date(input.seed.until) })[0]?.route).toBe(
    "/contacts",
  )
})

describe("writing planned claims", () => {
  const planned = [
    {
      target: "planned" as const,
      route: "/integrity",
      file: "a.spec.ts",
      claims: 163,
      regressed: 0,
    },
    {
      target: "planned" as const,
      route: "/contacts",
      file: "b.spec.ts",
      claims: 200,
      regressed: 0,
    },
  ]
  const assignedRoutes = {
    legacy: new Set<string>(),
    "new-app": new Set<string>(),
    planned: new Set<string>(),
  }
  const legacyLane = { lane: "mini", port: 9447, target: "legacy" as const }

  test("gives a lane with nothing to repair the route with the most claims to write", () => {
    expect(
      selectFixAssignments({
        freeLanes: [legacyLane],
        routes: [...routes, ...planned],
        assignedRoutes,
      }),
    ).toEqual([{ ...planned[1], lane: "mini", port: 9447 }])
  })

  test("starts repairs before new tests, and never puts both on one route", () => {
    const input = {
      freeLanes: [legacyLane, lanes[0]!],
      routes: [routes[1]!, ...planned],
      assignedRoutes,
    }
    expect(
      selectFixAssignments(input).map(({ lane, target, route }) => [lane, target, route]),
    ).toEqual([
      ["mini-route-check", "new-app", "/contacts"],
      ["mini", "planned", "/integrity"],
    ])
    expect(selectFixAssignments({ ...input, maxStarts: 1 }).map(({ target }) => target)).toEqual([
      "new-app",
    ])
  })
})
