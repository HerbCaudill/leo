import { describe, expect, test } from "vitest"

import { selectFixAssignments } from "../selectFixAssignments.ts"

const app = "new-app" as const
const lanes = [
  { target: app, lane: "mini-route-check", port: 9445 },
  { target: app, lane: "mini-review", port: 9446 },
]

const routes = [
  { target: app, route: "/tags", reviewFile: "tags.json", failing: 12, regressed: 0 },
  { target: app, route: "/contacts", reviewFile: "contacts.json", failing: 161, regressed: 0 },
  { target: app, route: "/datatables", reviewFile: "datatables.json", failing: 137, regressed: 0 },
  { target: app, route: "/forms", reviewFile: "forms.json", failing: 0, regressed: 0 },
]

describe("selectFixAssignments", () => {
  test("gives each free lane the route with the most failing claims", () => {
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes,
        assignedRoutes: { legacy: new Set(), "new-app": new Set() },
      }).map(assignment => [assignment.lane, assignment.route]),
    ).toEqual([
      ["mini-route-check", "/contacts"],
      ["mini-review", "/datatables"],
    ])
  })

  test("puts routes whose passing claims broke ahead of routes with more failures", () => {
    const withRegression = [
      ...routes,
      { target: app, route: "/tags/tag", reviewFile: "tags-tag.json", failing: 60, regressed: 51 },
    ]
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes: withRegression,
        assignedRoutes: { legacy: new Set(), "new-app": new Set() },
      }).map(assignment => assignment.route),
    ).toEqual(["/tags/tag", "/contacts"])
  })

  test("skips routes that already have an agent, and routes with nothing failing", () => {
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes,
        assignedRoutes: { legacy: new Set(), "new-app": new Set(["/contacts", "/datatables"]) },
      }),
    ).toEqual([
      {
        target: app,
        lane: "mini-route-check",
        port: 9445,
        route: "/tags",
        reviewFile: "tags.json",
        failing: 12,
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
        reviewFile: "contacts.json",
        failing: 35,
        regressed: 0,
        target: "legacy",
      },
      { route: "/forms", reviewFile: "forms.json", failing: 9, regressed: 0, target: "legacy" },
    ],
    assignedRoutes: { legacy: new Set(), "new-app": new Set() },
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
    assignedRoutes: { legacy: new Set(), "new-app": new Set() },
    maxStarts: 1,
  })
  expect(assignments.map(({ lane, route }) => [lane, route])).toEqual([["mini", "/contacts"]])
})

test("keeps both targets off stale fixtures until the handoff expires and holds new starts during seeding", () => {
  const input = {
    freeLanes: [...lanes, { lane: "mini", port: 9447, target: "legacy" as const }],
    routes: [...routes, { ...routes[1]!, target: "legacy" as const }],
    assignedRoutes: { legacy: new Set<string>(), "new-app": new Set<string>() },
    seed: { routes: ["/contacts"], until: "2026-12-17T14:00:00Z" },
    now: new Date("2026-12-16T15:00:00Z"),
  }
  expect(selectFixAssignments(input).map(a => a.route)).toEqual(["/datatables", "/tags"])
  expect(selectFixAssignments({ ...input, paused: true })).toEqual([])
  expect(selectFixAssignments({ ...input, now: new Date(input.seed.until) })[0]?.route).toBe(
    "/contacts",
  )
})
