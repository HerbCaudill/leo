import { execFileSync } from "node:child_process"
import { existsSync, rmSync } from "node:fs"
import { resolve, sep } from "node:path"

/**
 * Select recorded fix-agent assignments whose worktrees can be safely deleted: not active, not
 * already cleaned, and either settled or terminated in a failed/cancelled state.
 */
export function selectPrunableWorktreeAssignments(
  /** Current assignments and project thread states. */
  input: SelectPrunableWorktreeAssignmentsInput,
): FixAssignment[] {
  const threadById = new Map(input.threads.map(thread => [thread.threadId, thread]))
  return input.assignments.filter(assignment => {
    if (!assignment.threadId || assignment.worktreeCleaned) return false
    const thread = threadById.get(assignment.threadId)
    if (!thread || ACTIVE_STATUSES.has(thread.status)) return false
    return thread.settled || TERMINAL_UNSETTLED_STATUSES.has(thread.status)
  })
}

/**
 * Remove worktrees belonging to finished parity fix agents and return updated assignments with
 * `worktreeCleaned: true` on each cleaned entry. Only paths inside `worktreesRoot` are ever removed.
 */
export async function pruneFixWorktrees(
  /** Assignments, thread list, paths, and injected lookup/removal hooks. */
  input: PruneFixWorktreesInput,
): Promise<{ assignments: FixAssignment[]; removedPaths: string[] }> {
  const candidates = new Set(
    selectPrunableWorktreeAssignments({
      assignments: input.assignments,
      threads: input.threads,
    }).map(assignment => assignment.threadId),
  )
  if (!candidates.size) return { assignments: input.assignments, removedPaths: [] }

  const normalizedRoot = `${resolve(input.worktreesRoot)}${sep}`.toLowerCase()
  const remove = input.removeWorktree ?? defaultRemoveWorktree
  const maxRemovals = input.maxRemovals ?? DEFAULT_MAX_REMOVALS
  const cleanedIds = new Set<string>()
  const removedPaths: string[] = []

  for (const threadId of candidates) {
    if (removedPaths.length >= maxRemovals) break
    let worktreePath: string | null
    try {
      worktreePath = await input.inspectWorktreePath(threadId)
    } catch {
      continue
    }
    if (!worktreePath || !existsSync(worktreePath)) {
      cleanedIds.add(threadId)
      continue
    }
    const resolvedWorktree = resolve(worktreePath)
    if (!resolvedWorktree.toLowerCase().startsWith(normalizedRoot)) continue
    if (remove(resolvedWorktree, input.repositoryRoot)) {
      cleanedIds.add(threadId)
      removedPaths.push(resolvedWorktree)
    }
  }

  if (removedPaths.length && !input.removeWorktree) {
    try {
      execFileSync("git", ["worktree", "prune"], {
        cwd: input.repositoryRoot,
        stdio: "ignore",
      })
    } catch {
      // Best-effort metadata prune after directory removal.
    }
  }

  return {
    assignments: input.assignments.map(assignment =>
      cleanedIds.has(assignment.threadId) ? { ...assignment, worktreeCleaned: true } : assignment,
    ),
    removedPaths,
  }
}

/** Remove one registered or orphaned worktree directory under Windows/POSIX. */
const defaultRemoveWorktree = (worktreePath: string, repositoryRoot: string): boolean => {
  try {
    execFileSync("git", ["worktree", "remove", "--force", worktreePath], {
      cwd: repositoryRoot,
      stdio: "ignore",
    })
  } catch {
    // Fall back to direct removal when git no longer tracks the directory.
  }
  if (existsSync(worktreePath)) {
    try {
      rmSync(worktreePath, { recursive: true, force: true })
    } catch {
      return false
    }
  }
  return !existsSync(worktreePath)
}

const ACTIVE_STATUSES = new Set(["preparing", "queued", "starting", "running", "waiting"])
const TERMINAL_UNSETTLED_STATUSES = new Set(["failed", "cancelled"])
const DEFAULT_MAX_REMOVALS = 3

/** Persisted fix-agent assignment record. */
export type FixAssignment = {
  /** T3 thread ID. */
  threadId: string
  /** Lane assigned to the thread. */
  lane: string
  /** Route assigned to the thread. */
  route: string
  /** ISO start timestamp. */
  startedAt: string
  /** Whether the thread's worktree has already been cleaned up. */
  worktreeCleaned?: boolean
}

/** Minimal T3 thread summary needed to decide whether a worktree is prunable. */
export type FixThreadSummary = {
  /** T3 thread ID. */
  threadId: string
  /** Current T3 thread status. */
  status: string
  /** Whether the thread has been settled. */
  settled: boolean
}

/** Input for selecting prunable fix-agent assignments. */
export type SelectPrunableWorktreeAssignmentsInput = {
  /** Persisted assignments from `fix-agents.json`. */
  assignments: FixAssignment[]
  /** Project threads from `t3 thread list`. */
  threads: FixThreadSummary[]
}

/** Input for pruning finished parity fix-agent worktrees. */
export type PruneFixWorktreesInput = SelectPrunableWorktreeAssignmentsInput & {
  /** Allowed parent directory for T3 worktrees of this repo. */
  worktreesRoot: string
  /** Main git repository path for `git worktree remove` / `prune`. */
  repositoryRoot: string
  /** Look up a thread's worktree path from T3. */
  inspectWorktreePath: (
    /** T3 thread ID. */
    threadId: string,
  ) => Promise<string | null>
  /** Optional removal override for tests. */
  removeWorktree?: (
    /** Resolved path of the worktree to remove. */
    worktreePath: string,
    /** Main git repository path. */
    repositoryRoot: string,
  ) => boolean
  /** Cap directory deletions per call so a backlog never stalls the heartbeat; defaults to 3. */
  maxRemovals?: number
}
