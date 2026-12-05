import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join, relative } from "node:path"

import { runT3 } from "../heartbeat/runT3.ts"
import { selectFixAssignments, type FixLane, type RouteFailures } from "./selectFixAssignments.ts"

/**
 * Keep a parity fix agent running on each fix lane. When a lane's agent has finished, start a fresh
 * one on the route with the most failing new-app claims that no agent has had in the last day. No
 * model decides anything here; the agents do the fixing, and the sweep credits their commits.
 */

const PROJECT_ID = "mcp:802a52f5-16d8-45b2-8b93-ddf7a327e5e0"
const REVIEWS_DIRECTORY = "C:/Code/DevResults/parity-sweep/tests/e2e/coverage/reviews"
const STATE_PATH = join(homedir(), ".local/state/parity-sweep/fix-agents.json")
const FIX_LANES: FixLane[] = [
  { lane: "mini-route-check", port: 9445 },
  { lane: "mini-review", port: 9446 },
]
/** The `author` role in Herb's model table. */
const MODEL = { provider: "codex", model: "gpt-6.2-sol", option: "reasoningEffort=high" }
const ACTIVE_STATUSES = new Set(["preparing", "queued", "starting", "running", "waiting"])
const REASSIGN_AFTER_MS = 24 * 60 * 60 * 1000
const UNKNOWN_AGENT_HOLD_MS = 4 * 60 * 60 * 1000

type Assignment = { threadId: string; lane: string; route: string; startedAt: string }

const readAssignments = (): Assignment[] =>
  existsSync(STATE_PATH) ? JSON.parse(readFileSync(STATE_PATH, "utf8")).assignments : []

/** Read every route's failing new-app claims from the sweep checkout's review records. */
const readRouteFailures = (): RouteFailures[] => {
  const routes: RouteFailures[] = []
  const visit = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) visit(path)
      else if (entry.name.endsWith(".json")) {
        const record = JSON.parse(readFileSync(path, "utf8"))
        const failing = Object.values<Record<string, string>>(record.newApp?.failing ?? {}).reduce(
          (count, claims) => count + Object.keys(claims).length,
          0,
        )
        routes.push({
          route: record.route,
          reviewFile: relative(REVIEWS_DIRECTORY, path).replaceAll("\\", "/"),
          failing,
        })
      }
    }
  }
  visit(REVIEWS_DIRECTORY)
  return routes
}

/** The whole brief a fix agent gets. */
const brief = ({ lane, port, route, reviewFile, failing }: FixLane & RouteFailures) =>
  `I'm Leo, Herb's chief of staff. Make more e2e claims pass on the new app for the route \`${route}\` (review record \`tests/e2e/coverage/reviews/${reviewFile}\`; find its spec from there). The ledger shows ${failing} failing claims.

- Read \`apps/web/docs/e2e-parity.md\` first, especially "When a claim fails" and "When you change a claim". The default fix is in the app.
- Your lane is \`${lane}\`, app port ${port}. Prepare it from \`tests/e2e\` with \`pnpm run lane ${lane} validate-quick\`. If that refuses without admin rights, run it through \`Start-Process pwsh -Verb RunAs -Wait\`; the mini elevates without a prompt. Then iterate from \`apps/web\` with \`pnpm dev:parity --lane ${lane} --port ${port} --path <spec> --grep "<scenario>"\`. Restore the lane again before repeating mutating scenarios.
- Commit straight to main and push each fix as soon as its claims pass. Don't record coverage: a continuous sweep records results from main.
- If a failure needs a product decision, apply the parity default (match legacy), keep going, and list it in your final reply.
- Don't create gates, packets, manifests, scheduled tasks, custody files or approval steps. Don't use lane \`mini-vibe\`; the sweep owns it.

Stop when the remaining failures need someone else, or after about three hours. Reply with your commits, what's left and why, then settle this thread.`

/** Start fix agents on free lanes and return the new assignments. */
export async function dispatchFixAgents(now = new Date()): Promise<Assignment[]> {
  const threads: { threadId: string; status: string }[] = JSON.parse(
    await runT3(["thread", "list", "--project", PROJECT_ID, "--json", "--log-level", "error"]),
  )
  const active = new Set(
    threads.filter(thread => ACTIVE_STATUSES.has(thread.status)).map(thread => thread.threadId),
  )
  const assignments = readAssignments()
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

  const started: Assignment[] = []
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
    mkdirSync(join(homedir(), ".local/state/parity-sweep"), { recursive: true })
    writeFileSync(
      STATE_PATH,
      `${JSON.stringify({ assignments: [...assignments, ...started] }, null, 2)}\n`,
    )
  }
  return started
}

if (import.meta.url === `file:///${process.argv[1]?.replaceAll("\\", "/")}`)
  console.log(JSON.stringify(await dispatchFixAgents()))
