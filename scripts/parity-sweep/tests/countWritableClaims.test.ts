import { expect, test } from "vitest"

import { countWritableClaims } from "../countWritableClaims.ts"

const planned = { title: "not written yet", state: "planned" }
const written = { title: "sees the heading", state: "implemented", hash: "h1" }

/** Build a coverage report page whose /groups route has one scenario per blocker. */
const report = (blockers: (string | undefined)[]) => {
  const scenarios = blockers.map(description => ({
    title: description ?? "unblocked",
    claims: [planned, planned, written],
    blocker: description && { description },
  }))
  const data = {
    routes: [{ key: "/groups", source: { path: "tests/groups.spec.ts" }, scenarios }],
  }
  return `<script id="data" type="application/json">${JSON.stringify(data)}</script>`
}

const count = (...blockers: (string | undefined)[]) => countWritableClaims(report(blockers))[0]

test("counts a route's planned claims that need only test data or an author", () => {
  expect(
    count(
      undefined,
      "SQL fixture: a private audit target",
      "Authoring readiness: no native signal",
    ),
  ).toEqual({
    target: "planned",
    route: "/groups",
    file: "tests/groups.spec.ts",
    claims: 6,
    regressed: 0,
  })
})

test("leaves out claims that wait for legacy markup or an outside service", () => {
  expect(
    count(
      "Markup: label the identifier input",
      "SQL fixture: a private target; identifier label markup is also required",
      "External dependency: a real provider sign-in",
    )?.claims,
  ).toBe(0)
})
