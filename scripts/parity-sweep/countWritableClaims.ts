import { parseReportData } from "./parseReportData.ts"
import type { RouteWork } from "./selectFixAssignments.ts"

/**
 * Count each route's planned claims that an agent could write a test for now, from the coverage
 * report. Claims waiting for legacy markup or an outside service don't count: an agent can't clear
 * those alone. When their blocker is lifted in the spec, they count by themselves.
 */
export function countWritableClaims(
  /** The coverage report page. */
  html: string,
): RouteWork[] {
  const { routes } = parseReportData(html, "data") as PlannedCoverage
  return routes.map(({ key, source, scenarios }) => ({
    target: "planned",
    route: key,
    file: source.path,
    claims: scenarios
      .filter(({ blocker }) => isWritable(blocker?.description))
      .flatMap(scenario => scenario.claims)
      .filter(claim => claim.state === "planned").length,
    regressed: 0,
  }))
}

/** Whether a scenario is held up by nothing, by missing test data, or by how to write the test. */
const isWritable = (
  /** The scenario's recorded blocker, such as `SQL fixture: a contact in no group`. */
  blocker?: string,
) =>
  !blocker ||
  (/^(SQL fixture|Fixture|Authoring readiness)\b/.test(blocker) && !/markup/i.test(blocker))

/** The parts of the coverage report's data that describe planned claims. */
type PlannedCoverage = {
  routes: {
    /** Route key, such as `/administration/people/contacts`. */
    key: string
    /** The route's spec. */
    source: { path: string }
    scenarios: {
      blocker?: { description: string }
      claims: { state: string }[]
    }[]
  }[]
}
