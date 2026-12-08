import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { setTimeout as sleep } from "node:timers/promises"

import { pruneParityTempDirs } from "./pruneParityTempDirs.ts"

/**
 * Run DevResults parity sweep passes back to back, each on the latest main, in the sweep's own
 * checkout. The pass itself lives in devresults-next (`pnpm parity:sweep`); this loop only keeps the
 * checkout current and starts the next pass. Create the pause file to stop between passes.
 */

const checkout = "C:/Code/DevResults/parity-sweep"
const stateDirectory = path.join(os.homedir(), ".local/state/parity-sweep")
const pauseFile = path.join(stateDirectory, "paused")
const lockfileHashFile = path.join(stateDirectory, "installed-lockfile.sha256")

const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`)

const git = (...arguments_: string[]) =>
  execFileSync("git", arguments_, { cwd: checkout, encoding: "utf8" }).trim()

/** Run pnpm with inherited output; the shell resolves the pnpm.cmd shim on Windows. */
const pnpm = (arguments_: string[], cwd: string) =>
  spawnSync("pnpm", arguments_, { cwd, stdio: "inherit", shell: true }).status ?? 1

/** Install dependencies only when the lockfile changed since the last install. */
const installIfNeeded = () => {
  const hash = createHash("sha256")
    .update(readFileSync(path.join(checkout, "pnpm-lock.yaml")))
    .digest("hex")
  if (existsSync(lockfileHashFile) && readFileSync(lockfileHashFile, "utf8") === hash) return
  log("Lockfile changed; installing dependencies.")
  if (pnpm(["install", "--frozen-lockfile", "--prefer-offline"], checkout) !== 0)
    throw new Error("pnpm install failed")
  writeFileSync(lockfileHashFile, hash)
}

mkdirSync(stateDirectory, { recursive: true })
log("Parity sweep loop started.")
for (;;) {
  if (existsSync(pauseFile)) {
    await sleep(60_000)
    continue
  }
  try {
    // An interrupted pass can leave recorded files behind; they are the sweep's own output.
    git("checkout", "--", "tests/e2e/coverage/reviews")
    git("fetch", "origin", "main")
    git("checkout", "--detach", "origin/main")
    installIfNeeded()
    log(`Starting a pass at ${git("rev-parse", "--short=10", "HEAD")}.`)
    const exitCode = pnpm(["parity:sweep"], path.join(checkout, "apps/web"))
    log(`Pass finished with exit code ${exitCode}.`)
    const pruned = pruneParityTempDirs()
    if (pruned.length)
      log(`Pruned ${pruned.length} old parity temp director${pruned.length === 1 ? "y" : "ies"}.`)
    await sleep(exitCode === 0 ? 30_000 : 300_000)
  } catch (error) {
    log(`Pass could not start: ${error instanceof Error ? error.message : String(error)}`)
    await sleep(300_000)
  }
}
