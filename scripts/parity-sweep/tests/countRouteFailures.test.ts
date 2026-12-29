import { describe, expect, test } from "vitest"

import { countRouteFailures } from "../countRouteFailures.ts"
import { parseRepairableClaims } from "../parseRepairableClaims.ts"

/** Build a coverage report page whose /groups route has the given claims in one scenario. */
const report = (claims: object[]) => {
  const data = { routes: [{ key: "/groups", scenarios: [{ title: "contributor", claims }] }] }
  return `<script id="data" type="application/json">${JSON.stringify(data)}</script>`
}

const html = report([
  { title: "reads the group", hash: "new", newApp: "failing" },
  { title: "sees the heading", hash: "h1", newApp: "divergent" },
  { title: "sees the members", hash: "m1", newApp: "failing" },
  { title: "not written yet" },
])

const count = (record: object, baseline?: object) =>
  countRouteFailures({
    record: { route: "/groups", ...record },
    baseline,
    reviewFile: "groups.json",
    repairable: parseRepairableClaims(html),
  }).map(({ target, failing, regressed }) => ({ target, failing, regressed }))

describe("countRouteFailures", () => {
  test("ignores failures of claims that were retired or rewritten since they were recorded", () => {
    const failing = {
      contributor: { "reads the group": "old", "sees the members": "m1" },
      "retired scenario": { "sees Delete": "d1" },
    }
    expect(count({ newApp: { failing }, legacy: { failing } })).toEqual([
      { target: "legacy", failing: 1, regressed: 0 },
      { target: "new-app", failing: 1, regressed: 0 },
    ])
  })

  test("ignores approved differences on the new app, but not a legacy failure of the same claim", () => {
    const failing = { contributor: { "sees the heading": "h1" } }
    expect(count({ newApp: { failing }, legacy: { failing } })).toEqual([
      { target: "legacy", failing: 1, regressed: 0 },
      { target: "new-app", failing: 0, regressed: 0 },
    ])
  })

  test("counts a current failure as regressed when it passed at the baseline", () => {
    const claims = { contributor: { "sees the members": "m1" } }
    expect(count({ newApp: { failing: claims } }, { newApp: { passing: claims } })[1]).toEqual({
      target: "new-app",
      failing: 1,
      regressed: 1,
    })
  })

  test("counts nothing on a route that no longer exists", () => {
    const failing = { contributor: { "sees the members": "m1" } }
    expect(count({ route: "/gone", newApp: { failing } }).map(route => route.failing)).toEqual([
      0, 0,
    ])
  })
})

test("refuses a page without coverage data, so an unreadable report can't look like no failures", () => {
  expect(() => parseRepairableClaims("<html>Generating</html>")).toThrow()
})
