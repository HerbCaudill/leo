import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

import { ASANA_LOOKBACK_DAYS, ASANA_TOKEN_PATH, ASANA_WATCHED_PROJECTS } from "./constants.ts"
import { addDays } from "./date.ts"
import { selectAsanaTasks } from "./selectAsanaTasks.ts"
import type { AsanaBriefing, AsanaTask } from "./types.ts"

/**
 * Read the Asana tasks the schedule lane reviews: open tasks assigned to Herb in every workspace,
 * and the open and recently completed tasks in the watched family projects. Read-only.
 */
export async function readAsanaBriefing(
  /** The run's local date as `YYYY-MM-DD`. */
  date: string,
): Promise<AsanaBriefing> {
  const token = readFileSync(ASANA_TOKEN_PATH, "utf8").trim()
  const since = addDays(date, -ASANA_LOOKBACK_DAYS)

  const me = await getAsanaPage<{ workspaces: { gid: string }[] }>(token, "users/me", {
    opt_fields: "workspaces",
  })
  const [assigned, projects] = await Promise.all([
    Promise.all(
      me.data.workspaces.map(workspace =>
        getAllAsanaTasks(token, {
          assignee: "me",
          completed_since: "now",
          workspace: workspace.gid,
        }),
      ),
    ),
    Promise.all(
      ASANA_WATCHED_PROJECTS.map(async project => ({
        ...project,
        tasks: await getAllAsanaTasks(token, { completed_since: since, project: project.gid }),
      })),
    ),
  ])

  return selectAsanaTasks({ assigned: assigned.flat(), date, projects, since })
}

/** Read every page of a task query. */
async function getAllAsanaTasks(
  token: string,
  query: Record<string, string>,
): Promise<AsanaTask[]> {
  const tasks: AsanaTask[] = []
  let offset: string | undefined
  do {
    const page = await getAsanaPage<AsanaTask[]>(token, "tasks", {
      ...query,
      limit: "100",
      opt_fields: TASK_FIELDS,
      ...(offset ? { offset } : {}),
    })
    tasks.push(...page.data)
    offset = page.next_page?.offset
  } while (offset)
  return tasks
}

/** Make one authenticated GET request to the Asana API. */
async function getAsanaPage<T>(
  token: string,
  path: string,
  query: Record<string, string>,
): Promise<AsanaPage<T>> {
  const response = await fetch(
    `https://app.asana.com/api/1.0/${path}?${new URLSearchParams(query)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    },
  )
  if (!response.ok)
    throw new Error(
      `Asana ${path} returned ${response.status}: ${(await response.text()).slice(0, 300)}`,
    )
  return (await response.json()) as AsanaPage<T>
}

// CONSTANTS

const TASK_FIELDS = [
  "assignee.name",
  "completed",
  "completed_at",
  "created_at",
  "created_by.name",
  "due_on",
  "memberships.project.name",
  "memberships.section.name",
  "modified_at",
  "name",
  "notes",
  "permalink_url",
].join(",")

const REQUEST_TIMEOUT_MS = 30_000

// TYPES

/** One page of an Asana API response. */
type AsanaPage<T> = {
  /** The requested resource or list. */
  data: T
  /** Where the next page starts, when there is one. */
  next_page?: { offset: string } | null
}

// ENTRY POINT

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const date = process.argv[2]
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error("Usage: pnpm briefing:asana YYYY-MM-DD")
  console.log(JSON.stringify(await readAsanaBriefing(date), null, 2))
}
