import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { getCurrentLocation } from "./getCurrentLocation.ts"

/** Backtrack's iCloud CSV, relative to the Mac home directory. */
const backtrackPath =
  "Library/Mobile Documents/iCloud~com~adamlechowicz~Backtrack/Documents/backtrack.csv"

const sourcePath = process.argv[2] ?? process.env.BACKTRACK_CSV_PATH

process.stdout.write(`${readLocation()}\n`)

/** Read the latest Backtrack location, from the Mac over SSH when running on the mini. */
function readLocation(): string {
  if (sourcePath) return getCurrentLocation(readFileSync(sourcePath, "utf8"))
  if (process.platform !== "win32")
    return getCurrentLocation(readFileSync(join(homedir(), backtrackPath), "utf8"))

  // The CSV only exists on the Mac. It is unreachable while the Mac sleeps, so fall back to unknown.
  try {
    const csv = execFileSync(
      "ssh",
      [
        "-n",
        "-o",
        "BatchMode=yes",
        "-o",
        "ConnectTimeout=10",
        "mac",
        `tail -n 3 '${backtrackPath}'`,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30_000 },
    )
    return getCurrentLocation(csv)
  } catch {
    return "unknown"
  }
}
