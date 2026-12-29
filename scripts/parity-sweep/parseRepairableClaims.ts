import { claimKey } from "./claimKeys.ts"
import { parseReportData } from "./parseReportData.ts"
import type { FixTarget } from "./selectFixAssignments.ts"

/**
 * Read which claims a fix agent could repair, from the coverage report. Review records keep the
 * failures of claims that were since retired or rewritten, and count approved differences from
 * legacy as failures; the report knows the suite's current claims and which differences are approved.
 */
export function parseRepairableClaims(
  /** The coverage report page. */
  html: string,
): RepairableClaims {
  const { routes } = parseReportData(html, "data") as CoverageReport
  return new Map(
    routes.map(route => {
      const claims = route.scenarios.flatMap(scenario =>
        scenario.claims.flatMap(({ title, hash, newApp }) =>
          hash ? [{ key: claimKey(scenario.title, title, hash), newApp }] : [],
        ),
      )
      return [
        route.key,
        {
          legacy: new Set(claims.map(claim => claim.key)),
          // An approved difference is still a real claim about legacy, so it's only exempt here.
          "new-app": new Set(
            claims.filter(claim => claim.newApp !== "divergent").map(claim => claim.key),
          ),
        },
      ]
    }),
  )
}

/** Keys of the claims worth repairing on each target, by route. */
export type RepairableClaims = Map<string, Record<FixTarget, Set<string>>>

/** The parts of the coverage report's data that identify claims. */
type CoverageReport = {
  routes: {
    /** Route key, such as `/administration/people/contacts`. */
    key: string
    scenarios: {
      title: string
      claims: {
        title: string
        /** Hash of the claim's test code. Planned claims have none. */
        hash?: string
        /** Latest new-app result; `divergent` is a failure explained by an approved difference. */
        newApp?: string
      }[]
    }[]
  }[]
}
