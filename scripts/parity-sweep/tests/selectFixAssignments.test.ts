import { describe, expect, test } from "vitest"

import { selectFixAssignments } from "../selectFixAssignments.ts"

const lanes = [
  { lane: "mini-route-check", port: 9445 },
  { lane: "mini-review", port: 9446 },
]

const routes = [
  { route: "/tags", reviewFile: "tags.json", failing: 12, regressed: 0 },
  { route: "/contacts", reviewFile: "contacts.json", failing: 161, regressed: 0 },
  { route: "/datatables", reviewFile: "datatables.json", failing: 137, regressed: 0 },
  { route: "/forms", reviewFile: "forms.json", failing: 0, regressed: 0 },
]

describe("selectFixAssignments", () => {
  test("gives each free lane the route with the most failing claims", () => {
    expect(
      selectFixAssignments({ freeLanes: lanes, routes, assignedRoutes: new Set() }).map(
        assignment => [assignment.lane, assignment.route],
      ),
    ).toEqual([
      ["mini-route-check", "/contacts"],
      ["mini-review", "/datatables"],
    ])
  })

  test("puts routes whose passing claims broke ahead of routes with more failures", () => {
    const withRegression = [
      ...routes,
      { route: "/tags/tag", reviewFile: "tags-tag.json", failing: 60, regressed: 51 },
    ]
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes: withRegression,
        assignedRoutes: new Set(),
      }).map(assignment => assignment.route),
    ).toEqual(["/tags/tag", "/contacts"])
  })

  test("skips routes that already have an agent, and routes with nothing failing", () => {
    expect(
      selectFixAssignments({
        freeLanes: lanes,
        routes,
        assignedRoutes: new Set(["/contacts", "/datatables"]),
      }),
    ).toEqual([
      {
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
