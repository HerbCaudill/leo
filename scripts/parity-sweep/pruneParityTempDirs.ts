import { readdirSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

/**
 * Remove completed `parity-XXXXXX` temp directories older than `maxAgeMs`, skipping anything still
 * active or locked. Checks immediate children's mtimes too, since long sweeps write into subfolders
 * while the parent directory's mtime stays at creation time.
 */
export function pruneParityTempDirs(
  /** Directory and age cutoff options. */
  options: PruneParityTempDirsOptions = {},
): string[] {
  const tempDir = options.tempDir ?? tmpdir()
  const nowMs = (options.now ?? new Date()).getTime()
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS
  const removed: string[] = []

  let entries
  try {
    entries = readdirSync(tempDir, { withFileTypes: true })
  } catch {
    return removed
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || !PARITY_TEMP_PATTERN.test(entry.name)) continue
    const directoryPath = join(tempDir, entry.name)
    const latestActivityMs = readLatestActivityMs(directoryPath)
    if (latestActivityMs === null || nowMs - latestActivityMs < maxAgeMs) continue
    try {
      rmSync(directoryPath, { recursive: true, force: true })
      removed.push(directoryPath)
    } catch {
      // Skip directories with open handles so active runs are never disrupted.
    }
  }
  return removed
}

/** Read the newest mtime across a directory and its immediate entries. */
const readLatestActivityMs = (directoryPath: string): number | null => {
  try {
    let latest = statSync(directoryPath).mtimeMs
    for (const child of readdirSync(directoryPath)) {
      try {
        const childMtime = statSync(join(directoryPath, child)).mtimeMs
        if (childMtime > latest) latest = childMtime
      } catch {
        // Ignore entries removed concurrently.
      }
    }
    return latest
  } catch {
    return null
  }
}

const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000
const PARITY_TEMP_PATTERN = /^parity-[A-Za-z0-9]{6}$/

/** Options for pruning old parity temp directories. */
export type PruneParityTempDirsOptions = {
  /** Temp directory root; defaults to `os.tmpdir()`. */
  tempDir?: string
  /** Reference time; defaults to now. */
  now?: Date
  /** Minimum inactivity age before deletion; defaults to 24 hours. */
  maxAgeMs?: number
}
