import { describe, expect, test } from "vitest"

import { selectFixAssignments } from "../selectFixAssignments.ts"

const lanes = [
  { lane: "mini-route-check", port: 9445 },
  { lane: "mini-review", port: 9446 },
]

const routes = [
  { route: "/tags", reviewFile: "tags.json", failing: 12 },
  { route: "/contacts", reviewFile: "contacts.json", failing: 161 },
  { route: "/datatables", reviewFile: "datatables.json", failing: 137 },
  { route: "/forms", reviewFile: "forms.json", failing: 0 },
]

describe("selectFixAssignments", () => {
  test("gives each free lane the route with the most failing claims", () => {
    expect(selectFixAssignments({ freeLanes: lanes, routes, assignedRoutes: new Set() })).toEqual([
      {
        lane: "mini-route-check",
        port: 9445,
        route: "/contacts",
        reviewFile: "contacts.json",
        failing: 161,
      },
      {
        lane: "mini-review",
        port: 9446,
        route: "/datatables",
        reviewFile: "datatables.json",
        failing: 137,
      },
    ])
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
      },
    ])
  })
})
