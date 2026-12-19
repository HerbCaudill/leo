import { applyReview } from "./applyReview.ts"
import { parseApplyArgs } from "./parseApplyArgs.ts"

/** Apply one review decision and print the verified result: `pnpm review:apply <taskId> …`. */
async function main() {
  const report = await applyReview(parseApplyArgs(process.argv.slice(2)))
  process.stdout.write(JSON.stringify(report, null, 2) + "\n")
  // Conflicts, uncertain receipts and read-back mismatches all need the caller's attention.
  if (!report.verified) process.exitCode = 1
}

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 2
})
