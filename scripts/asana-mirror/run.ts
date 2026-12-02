import { mkdirSync } from "node:fs"
import { dirname } from "node:path"
import { pathToFileURL } from "node:url"
import { acquireMorningBriefingRunLock } from "../morning-briefing/runLock.ts"
import { ASANA_MIRROR_LOCK_PATH } from "./constants.ts"
import { syncAsanaMirror } from "./syncAsanaMirror.ts"

/** Run one locked Asana-to-Tasks mirror pass from the CLI. */
export async function runAsanaMirrorCli(
  /** Command-line flags after the script path. */
  argv: readonly string[] = process.argv.slice(2),
): Promise<number> {
  const dryRun = argv.includes("--dry-run")
  const printJson = argv.includes("--json") || dryRun

  mkdirSync(dirname(ASANA_MIRROR_LOCK_PATH), { recursive: true, mode: 0o700 })
  let release: () => void
  try {
    release = acquireMorningBriefingRunLock(ASANA_MIRROR_LOCK_PATH)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      console.log(`${new Date().toISOString()} asana-mirror skipped: another run holds the lock`)
      return 0
    }
    throw error
  }

  try {
    const result = await syncAsanaMirror({ dryRun })
    if (printJson) console.log(JSON.stringify(result, null, 2))
    else
      console.log(
        `${new Date().toISOString()} asana-mirror open=${result.openAssignedCount} tracked=${result.trackedCount} actions=${result.actions.length} errors=${result.errors.length}`,
      )
    if (!printJson && result.actions.length > 0)
      for (const action of result.actions)
        console.log(`  [${action.kind}] ${action.asanaGid} ${action.title} — ${action.detail}`)
    if (!printJson && result.errors.length > 0)
      for (const error of result.errors) console.error(`  [error] ${error}`)
    return result.errors.length > 0 ? 1 : 0
  } finally {
    release()
  }
}

// ENTRY POINT

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exit(await runAsanaMirrorCli())
