import { execFileSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statfsSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { join, relative } from "node:path"

import { runT3 } from "../heartbeat/runT3.ts"
import {
  pruneFixWorktrees,
  type FixAssignment,
  type FixThreadSummary,
} from "./pruneFixWorktrees.ts"
import { pruneParityTempDirs } from "./pruneParityTempDirs.ts"
import { selectFixAssignments, type FixLane, type RouteFailures } from "./selectFixAssignments.ts"
import { emptyTrashInBackground } from "./trash.ts"

/**
 * Keep a parity fix agent running on each fix lane. When a lane's agent has finished, start a fresh
 * one on the next route that no agent has had in the last day, as selectFixAssignments ranks them. No
 * model decides anything here; the agents do the fixing, and the sweep credits their commits.
 */

const PROJECT_ID = "mcp:802a52f5-16d8-45b2-8b93-ddf7a327e5e0"
const REPOSITORY_ROOT = "C:/Code/DevResults/devresults-next"
const WORKTREES_ROOT = join(homedir(), ".t3/worktrees/devresults-next")
const REVIEWS_DIRECTORY = "C:/Code/DevResults/parity-sweep/tests/e2e/coverage/reviews"
const STATE_PATH = join(homedir(), ".local/state/parity-sweep/fix-agents.json")
const FIX_LANES: FixLane[] = [
  { lane: "mini-route-check", port: 9445 },
  { lane: "mini-review", port: 9446 },
  { lane: "mini", port: 9447 },
]
/** The ledger just before the continuous sweep first published: what passed under the old process. */
const BASELINE_REVISION = "55db430863^"
/** The `author` role in Herb's model table. */
const MODEL = { provider: "codex", model: "gpt-6.2-sol", option: "reasoningEffort=high" }
const ACTIVE_STATUSES = new Set(["preparing", "queued", "starting", "running", "waiting"])
const REASSIGN_AFTER_MS = 24 * 60 * 60 * 1000
const UNKNOWN_AGENT_HOLD_MS = 4 * 60 * 60 * 1000
const MIN_FREE_DISK_BYTES = 5 * 1024 * 1024 * 1024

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

/** Read every route's failing new-app claims from the sweep checkout's review records. */
const readRouteFailures = (): RouteFailures[] => {
  const routes: RouteFailures[] = []
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) visit(path)
      else if (entry.name.endsWith(".json")) {
        const record = JSON.parse(readFileSync(path, "utf8"))
        const reviewFile = relative(REVIEWS_DIRECTORY, path).replaceAll("\\", "/")
        const failing = claimHashes(record.newApp?.failing)
        const passedBefore = claimHashes(readBaselineRecord(reviewFile)?.newApp?.passing)
        routes.push({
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

/** The whole brief a fix agent gets. */
const brief = ({ lane, port, route, reviewFile, failing, regressed }: FixLane & RouteFailures) =>
  `I'm Leo, Herb's chief of staff. Make more e2e claims pass on the new app for the route \`${route}\` (review record \`tests/e2e/coverage/reviews/${reviewFile}\`; find its spec from there). The ledger shows ${failing} failing claims${regressed ? `, and ${regressed} of them passed before with the same test code, so look first for a recent app or helper change that broke them together` : ""}.

- Read \`apps/web/docs/e2e-parity.md\` first, especially "When a claim fails" and "When you change a claim". The default fix is in the app.
- Your lane is \`${lane}\`, app port ${port}. Prepare it from \`tests/e2e\` with \`pnpm run lane ${lane} validate-quick\`. If that refuses without admin rights, run it through \`Start-Process pwsh -Verb RunAs -Wait\`; the mini elevates without a prompt. Then iterate from \`apps/web\` with \`pnpm dev:parity --lane ${lane} --port ${port} --path <spec> --grep "<scenario>"\`. Restore the lane again before repeating mutating scenarios.
- Commit straight to main and push each fix as soon as its claims pass. Don't record coverage: a continuous sweep records results from main.
- If a failure needs a product decision, apply the parity default (match legacy), keep going, and list it in your final reply.
- Don't create gates, packets, manifests, scheduled tasks, custody files or approval steps. Don't use lane \`mini-vibe\`; the sweep owns it.

Stop when the remaining failures need someone else, or after about three hours. Reply with your commits, what's left and why, then settle this thread.`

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
  const assignedRoutes = new Set(
    assignments
      .filter(
        assignment =>
          active.has(assignment.threadId) ||
          now.getTime() - Date.parse(assignment.startedAt) < REASSIGN_AFTER_MS,
      )
      .map(assignment => assignment.route),
  )
  const selected = selectFixAssignments({
    freeLanes: FIX_LANES.filter(lane => !busyLanes.has(lane.lane)),
    routes: readRouteFailures(),
    assignedRoutes,
  })

  const started: FixAssignment[] = []
  for (const assignment of selected) {
    const output = await runT3(
      [
        "thread",
        "start",
        PROJECT_ID,
        "-",
        "--title",
        `Parity fixes: ${assignment.route}`,
        "--provider",
        MODEL.provider,
        "--model",
        MODEL.model,
        "--option",
        MODEL.option,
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
