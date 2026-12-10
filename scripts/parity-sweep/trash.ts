import { spawn } from "node:child_process"
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { constants, homedir, setPriority } from "node:os"
import { basename, join } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * Deleting a pnpm worktree or a sweep's Playwright output means removing hundreds of thousands of
 * files, which takes many minutes on Windows. Renaming a directory on the same drive is instant. So
 * cleanup moves directories here, and a detached, low-priority process deletes them later, so the
 * heartbeat never waits on deletion.
 */
export const TRASH_DIRECTORY = join(homedir(), ".local/state/parity-sweep/trash")

/**
 * Move a directory into the trash and return its new path. Returns null when the move fails,
 * usually because a process still has files open inside it; the caller can try again later.
 */
export function moveToTrash(
  /** Directory to move. Must be on the same drive as the trash. */
  path: string,
  /** Trash directory; defaults to `TRASH_DIRECTORY`. */
  trashDirectory = TRASH_DIRECTORY,
): string | null {
  const trashedPath = join(trashDirectory, `${Date.now()}-${basename(path)}`)
  try {
    mkdirSync(trashDirectory, { recursive: true })
    renameSync(path, trashedPath)
    return trashedPath
  } catch {
    return null
  }
}

/** Delete everything in the trash, unless another live process is already doing it. */
export function emptyTrash(
  /** Trash directory; defaults to `TRASH_DIRECTORY`. */
  trashDirectory = TRASH_DIRECTORY,
): void {
  const lockPath = `${trashDirectory}.lock`
  if (isHeldByLiveProcess(lockPath)) return
  writeFileSync(lockPath, String(process.pid))
  try {
    for (const entry of readdirSync(trashDirectory)) {
      try {
        rmSync(join(trashDirectory, entry), { recursive: true, force: true })
      } catch {
        // A later run finishes whatever this one couldn't delete.
      }
    }
  } catch {
    // No trash yet.
  } finally {
    rmSync(lockPath, { force: true })
  }
}

/** Start `emptyTrash` in a detached, low-priority process and return without waiting for it. */
export function emptyTrashInBackground(): void {
  const child = spawn(process.execPath, ["--no-warnings", fileURLToPath(import.meta.url)], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  })
  child.on("error", () => {})
  if (child.pid)
    try {
      setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL)
    } catch {
      // Normal priority still works, just with more contention.
    }
  child.unref()
}

/** Whether the lock file names a process that is still running. */
const isHeldByLiveProcess = (lockPath: string): boolean => {
  try {
    process.kill(Number(readFileSync(lockPath, "utf8")), 0)
    return true
  } catch {
    return false
  }
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll("\\", "/")}`) emptyTrash()
