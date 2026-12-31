import { claimKeys, type ClaimHashes } from "./claimKeys.ts"
import type { RepairableClaims } from "./parseRepairableClaims.ts"
import type { RouteWork } from "./selectFixAssignments.ts"

/** Count a route's repairable failures on each target. */
export function countRouteFailures(
  /** The route's review record, now and at the baseline, and the suite's repairable claims. */
  input: {
    /** The latest review record. */
    record: ReviewRecord & { route: string }
    /** The record before the continuous sweep, if the route existed then. */
    baseline?: ReviewRecord
    /** Review record path under `tests/e2e/coverage/reviews`. */
    reviewFile: string
    /** Claims worth repairing, by route. */
    repairable: RepairableClaims
  },
): RouteWork[] {
  const { record, reviewFile } = input
  const { route } = record
  const repairable = input.repairable.get(route)
  const legacy = claimKeys(record.legacy?.failing).filter(key => repairable?.legacy.has(key))
  const newApp = claimKeys(record.newApp?.failing).filter(key => repairable?.["new-app"].has(key))
  const passedBefore = new Set(claimKeys(input.baseline?.newApp?.passing))
  return [
    { target: "legacy", route, file: reviewFile, claims: legacy.length, regressed: 0 },
    {
      target: "new-app",
      route,
      file: reviewFile,
      claims: newApp.length,
      regressed: newApp.filter(key => passedBefore.has(key)).length,
    },
  ]
}

/** The parts of a route's review record that hold sweep results. */
type ReviewRecord = {
  legacy?: { failing?: ClaimHashes }
  newApp?: { failing?: ClaimHashes; passing?: ClaimHashes }
}
