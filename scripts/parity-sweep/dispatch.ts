import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statfsSync,
  writeFileSync,
} from "node:fs"
import { freemem, homedir } from "node:os"
import { join, relative } from "node:path"

import { runT3 } from "../heartbeat/runT3.ts"
import { resolveCodexVariant } from "../morning-briefing/resolveCodexVariant.ts"
import {
  pruneFixWorktrees,
  type FixAssignment,
  type FixThreadSummary,
} from "./pruneFixWorktrees.ts"
import { blockedRoutes } from "./blockedRoutes.ts"
import { pruneParityTempDirs } from "./pruneParityTempDirs.ts"
import { selectFixAssignments, type FixLane, type RouteFailures } from "./selectFixAssignments.ts"
import { emptyTrashInBackground } from "./trash.ts"

/**
 * Keep a parity fix agent running on each fix lane. When a lane's agent has finished, start a fresh
 * one on the next free route (see blockedRoutes), as selectFixAssignments ranks them. No
 * model decides anything here; the agents do the fixing, and the sweep credits their commits.
 */

const PROJECT_ID = "mcp:802a52f5-16d8-45b2-8b93-ddf7a327e5e0"
const REPOSITORY_ROOT = "C:/Code/DevResults/devresults-next"
const WORKTREES_ROOT = join(homedir(), ".t3/worktrees/devresults-next")
const REVIEWS_DIRECTORY = "C:/Code/DevResults/parity-sweep/tests/e2e/coverage/reviews"
const STATE_DIRECTORY = join(homedir(), ".local/state/parity-sweep")
const STATE_PATH = join(STATE_DIRECTORY, "fix-agents.json")
const SEED_HANDOFF = join(STATE_DIRECTORY, "seed-handoff.json")
const FIX_LANES: FixLane[] = [
  { target: "new-app", lane: "mini-route-check", port: 9445 },
  { target: "new-app", lane: "mini-review", port: 9446 },
  { target: "legacy", lane: "mini", port: 9447 },
]
/** The ledger just before the continuous sweep first published: what passed under the old process. */
const BASELINE_REVISION = "55db430863^"
/** Fix agents run in the `author` role from Herb's model roles table. */
const FIX_AGENT_ROLE = "author"
const ACTIVE_STATUSES = new Set(["preparing", "queued", "starting", "running", "waiting"])
const UNKNOWN_AGENT_HOLD_MS = 4 * 60 * 60 * 1000
const MIN_FREE_DISK_BYTES = 5 * 1024 * 1024 * 1024
/**
 * Each agent brings up its own worktree, lane and browsers. Below this much available memory the mini
 * pages heavily, the T3 server stalls, and its database writes fail with SQLITE_BUSY.
 */
const MIN_AVAILABLE_MEMORY_BYTES = 6 * 1024 * 1024 * 1024
/** Worktree setups started together saturate the disk, so a run starts one agent at most. */
const MAX_STARTS_PER_RUN = 1

const readAssignments = (): FixAssignment[] =>
  existsSync(STATE_PATH) ? JSON.parse(readFileSync(STATE_PATH, "utf8")).assignments : []

const writeAssignments = (assignments: FixAssignment[]) => {
  mkdirSync(join(homedir(), ".local/state/parity-sweep"), { recursive: true })
  writeFileSync(STATE_PATH, `${JSON.stringify({ assignments }, null, 2)}\n`)
}

/** Read a thread's worktree path from T3, returning null if it has none. */
const readThreadWorktreePath = async (threadId: string): Promise<string | null> => {
  const output = await runT3(["thread", "show", threadId, "--json", "--log-level", "error"])
  const parsed = JSON.parse(output) as { thread?: { worktreePath?: string | null } }
  return parsed.thread?.worktreePath ?? null
}

/** Check available bytes on the drive holding T3 worktrees. */
const readFreeDiskBytes = (): number => {
  const stats = statfsSync(existsSync(WORKTREES_ROOT) ? WORKTREES_ROOT : homedir())
  return stats.bavail * stats.bsize
}

/** Flatten a run's scenarios into "scenario, claim, hash" keys, so a changed test never matches. */
const claimHashes = (scenarios: Record<string, Record<string, string>> | undefined) =>
  new Set(
    Object.entries(scenarios ?? {}).flatMap(([scenario, claims]) =>
      Object.entries(claims).map(([claim, hash]) => `${scenario}|${claim}|${hash}`),
    ),
  )

/** Read a route's review record as it stood at the baseline, if it existed then. */
const readBaselineRecord = (reviewFile: string) => {
  try {
    return JSON.parse(
      execFileSync(
        "git",
        ["show", `${BASELINE_REVISION}:tests/e2e/coverage/reviews/${reviewFile}`],
        {
          cwd: REVIEWS_DIRECTORY,
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        },
      ),
    )
  } catch {
    return undefined
  }
}

/** Read every route's failures on each target from the sweep checkout's review records. */
const readRouteFailures = (): RouteFailures[] => {
  const routes: RouteFailures[] = []
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) visit(path)
      else if (entry.name.endsWith(".json")) {
        const record = JSON.parse(readFileSync(path, "utf8"))
        const reviewFile = relative(REVIEWS_DIRECTORY, path).replaceAll("\\", "/")
        routes.push({
          target: "legacy",
          route: record.route,
          reviewFile,
          failing: claimHashes(record.legacy?.failing).size,
          regressed: 0,
        })
        const failing = claimHashes(record.newApp?.failing)
        const passedBefore = claimHashes(readBaselineRecord(reviewFile)?.newApp?.passing)
        routes.push({
          target: "new-app",
          route: record.route,
          reviewFile,
          failing: failing.size,
          regressed: [...failing].filter(claim => passedBefore.has(claim)).length,
        })
      }
    }
  }
  visit(REVIEWS_DIRECTORY)
  return routes
}

/** Fill the target-specific brief with the selected lane and route. */
function brief(
  /** Lane and failure totals from the sweep. */
  assignment: FixLane & RouteFailures,
) {
  const template = readFileSync(
    new URL(`./${assignment.target}.prompt.md`, import.meta.url),
    "utf8",
  )
  return template.replace(/{{(\w+)}}/g, (_, key: keyof typeof assignment) =>
    String(assignment[key]),
  )
}

/** Start fix agents on free lanes and return the new assignments. */
export async function dispatchFixAgents(now = new Date()): Promise<FixAssignment[]> {
  const threads: FixThreadSummary[] = JSON.parse(
    await runT3(["thread", "list", "--project", PROJECT_ID, "--json", "--log-level", "error"]),
  )
  const prunedTempDirs = pruneParityTempDirs({ now })
  if (prunedTempDirs.length)
    console.log(
      `Pruned ${prunedTempDirs.length} old parity temp director${prunedTempDirs.length === 1 ? "y" : "ies"}.`,
    )

  const rawAssignments = readAssignments()
  const { assignments, removedPaths } = await pruneFixWorktrees({
    assignments: rawAssignments,
    threads,
    worktreesRoot: WORKTREES_ROOT,
    repositoryRoot: REPOSITORY_ROOT,
    inspectWorktreePath: readThreadWorktreePath,
  })
  if (assignments !== rawAssignments) writeAssignments(assignments)
  if (removedPaths.length)
    console.log(
      `Pruned ${removedPaths.length} finished parity fix worktree${removedPaths.length === 1 ? "" : "s"}.`,
    )
  // Deleting what was just trashed takes minutes, so it happens outside the heartbeat.
  emptyTrashInBackground()

  const freeBytes = readFreeDiskBytes()
  if (freeBytes < MIN_FREE_DISK_BYTES) {
    console.error(
      `Skipping parity fix dispatch: only ${(freeBytes / 1024 ** 3).toFixed(2)} GiB free on worktree drive.`,
    )
    return []
  }
  const availableMemory = freemem()
  if (availableMemory < MIN_AVAILABLE_MEMORY_BYTES) {
    console.error(
      `Skipping parity fix dispatch: only ${(availableMemory / 1024 ** 3).toFixed(2)} GiB of memory available.`,
    )
    return []
  }

  const active = new Set(
    threads.filter(thread => ACTIVE_STATUSES.has(thread.status)).map(thread => thread.threadId),
  )
  // An agent whose id couldn't be read holds its lane for a while, so a lane never gets two agents.
  const busyLanes = new Set(
    assignments
      .filter(assignment =>
        assignment.threadId
          ? active.has(assignment.threadId)
          : now.getTime() - Date.parse(assignment.startedAt) < UNKNOWN_AGENT_HOLD_MS,
      )
      .map(assignment => assignment.lane),
  )
  const selected = selectFixAssignments({
    now,
    seed: existsSync(SEED_HANDOFF) ? JSON.parse(readFileSync(SEED_HANDOFF, "utf8")) : undefined,
    paused: existsSync(join(STATE_DIRECTORY, "paused")),
    maxStarts: MAX_STARTS_PER_RUN,
    freeLanes: FIX_LANES.filter(lane => !busyLanes.has(lane.lane)),
    routes: readRouteFailures(),
    assignedRoutes: {
      legacy: blockedRoutes({ assignments, threads, now, target: "legacy" }),
      "new-app": blockedRoutes({ assignments, threads, now, target: "new-app" }),
    },
  })

  const started: FixAssignment[] = []
  if (!selected.length) return started
  const { model, effort } = resolveCodexVariant(FIX_AGENT_ROLE)
  for (const assignment of selected) {
    const output = await runT3(
      [
        "thread",
        "start",
        PROJECT_ID,
        "-",
        "--title",
        `${assignment.target === "legacy" ? "Legacy parity fixes" : "Parity fixes"}: ${assignment.route}`,
        "--provider",
        "codex",
        "--model",
        model,
        "--option",
        `reasoningEffort=${effort}`,
        "--worktree",
        "origin/main",
        "--json",
        "--log-level",
        "error",
      ],
      brief(assignment),
    )
    started.push({
      threadId: output.match(/"threadId"\s*:\s*"([^"]+)"/)?.[1] ?? "",
      target: assignment.target,
      lane: assignment.lane,
      route: assignment.route,
      startedAt: now.toISOString(),
    })
    // Save after each start, so a later failure can't hide an agent that is already running.
    writeAssignments([...assignments, ...started])
  }
  return started
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll("\\", "/")}`)
  console.log(JSON.stringify(await dispatchFixAgents()))
