import { loadReview } from "./loadReview.ts"

/** Print the review scope as JSON: `pnpm review:load [views…]`. */
async function main() {
  const views = process.argv.slice(2)
  const review = await loadReview({ views: views.length ? views : DEFAULT_VIEWS })
  process.stdout.write(JSON.stringify(review, null, 2) + "\n")
}

const DEFAULT_VIEWS = ["inbox", "next-steps", "other", "active"]

main().catch(error => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exitCode = 2
})
