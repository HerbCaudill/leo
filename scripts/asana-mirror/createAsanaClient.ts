import { readFileSync } from "node:fs"
import { ASANA_TOKEN_PATH } from "./constants.ts"
import type { AsanaClient, AsanaCurrentUser, AsanaMirrorTask } from "./types.ts"

/** Create a REST client for Asana task reads and completion updates. */
export function createAsanaClient(
  /** Optional explicit token or fetch override for tests. */
  options: { token?: string; fetch?: typeof fetch } = {},
): AsanaClient {
  const token = (options.token ?? readFileSync(ASANA_TOKEN_PATH, "utf8")).trim()
  if (!token) throw new Error("Asana token is required")
  const fetchImpl = options.fetch ?? fetch

  return {
    async getCurrentUser(): Promise<AsanaCurrentUser> {
      const response = await requestJson<AsanaPage<AsanaCurrentUser>>(
        fetchImpl,
        token,
        "GET",
        "users/me",
        { opt_fields: "gid,workspaces.gid" },
      )
      return response.data
    },

    async listAssignedOpenTasks(workspaceGid: string): Promise<AsanaMirrorTask[]> {
      const tasks: AsanaMirrorTask[] = []
      let offset: string | undefined
      do {
        const page = await requestJson<AsanaPage<RawAsanaTask[]>>(
          fetchImpl,
          token,
          "GET",
          "tasks",
          {
            assignee: "me",
            completed_since: "now",
            limit: "100",
            opt_fields: TASK_FIELDS,
            workspace: workspaceGid,
            ...(offset ? { offset } : {}),
          },
        )
        tasks.push(...page.data.map(normalizeAsanaTask))
        offset = page.next_page?.offset
      } while (offset)
      return tasks
    },

    async getTask(gid: string): Promise<AsanaMirrorTask | null> {
      const response = await requestJsonOrNotFound<AsanaPage<RawAsanaTask>>(
        fetchImpl,
        token,
        "GET",
        `tasks/${encodeURIComponent(gid)}`,
        { opt_fields: TASK_FIELDS },
      )
      return response ? normalizeAsanaTask(response.data) : null
    },

    async setCompleted(gid: string, completed: boolean): Promise<AsanaMirrorTask> {
      const response = await requestJson<AsanaPage<RawAsanaTask>>(
        fetchImpl,
        token,
        "PUT",
        `tasks/${encodeURIComponent(gid)}`,
        { opt_fields: TASK_FIELDS },
        { data: { completed } },
      )
      const task = normalizeAsanaTask(response.data)
      if (task.completed !== completed)
        throw new Error(`Asana task ${gid} completed flag did not match expected ${completed}`)
      return task
    },
  }
}

/** Normalize raw Asana API fields into the mirror's flat task record. */
function normalizeAsanaTask(
  /** Raw Asana task payload. */
  raw: RawAsanaTask,
): AsanaMirrorTask {
  const projects = [
    ...new Set(
      (raw.memberships ?? [])
        .map(membership => membership.project?.name?.trim())
        .filter((name): name is string => Boolean(name)),
    ),
  ]
  return {
    gid: raw.gid,
    name: raw.name ?? "",
    notes: raw.notes ?? "",
    completed: Boolean(raw.completed),
    assigneeGid: raw.assignee?.gid ?? null,
    dueOn: raw.due_on ?? null,
    startOn: raw.start_on ?? null,
    projects,
    parentName: raw.parent?.name?.trim() || null,
    permalinkUrl: raw.permalink_url,
  }
}

/** Perform an authenticated Asana API request and require a 2xx response. */
async function requestJson<T>(
  /** Fetch implementation. */
  fetchImpl: typeof fetch,
  /** Asana bearer token. */
  token: string,
  /** HTTP method. */
  method: "GET" | "PUT",
  /** API path beneath `/api/1.0/`. */
  path: string,
  /** Query parameters. */
  query: Record<string, string>,
  /** Optional JSON request body. */
  body?: unknown,
): Promise<T> {
  const response = await sendRequest(fetchImpl, token, method, path, query, body)
  if (!response.ok)
    throw new Error(
      `Asana ${method} ${path} returned ${response.status}: ${(await response.text()).slice(0, 300)}`,
    )
  return (await response.json()) as T
}

/** Perform an authenticated Asana API GET request, returning null only on HTTP 404. */
async function requestJsonOrNotFound<T>(
  /** Fetch implementation. */
  fetchImpl: typeof fetch,
  /** Asana bearer token. */
  token: string,
  /** HTTP method. */
  method: "GET",
  /** API path beneath `/api/1.0/`. */
  path: string,
  /** Query parameters. */
  query: Record<string, string>,
): Promise<T | null> {
  const response = await sendRequest(fetchImpl, token, method, path, query)
  if (response.status === 404) return null
  if (!response.ok)
    throw new Error(
      `Asana ${method} ${path} returned ${response.status}: ${(await response.text()).slice(0, 300)}`,
    )
  return (await response.json()) as T
}

/** Send one authenticated request to the Asana REST API with a bounded timeout. */
function sendRequest(
  /** Fetch implementation. */
  fetchImpl: typeof fetch,
  /** Asana bearer token. */
  token: string,
  /** HTTP method. */
  method: "GET" | "PUT",
  /** API path beneath `/api/1.0/`. */
  path: string,
  /** Query parameters. */
  query: Record<string, string>,
  /** Optional JSON request body. */
  body?: unknown,
): Promise<Response> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers["Content-Type"] = "application/json"
  return fetchImpl(`https://app.asana.com/api/1.0/${path}?${new URLSearchParams(query)}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  })
}

// CONSTANTS

const TASK_FIELDS = [
  "assignee.gid",
  "completed",
  "due_on",
  "gid",
  "memberships.project.name",
  "name",
  "notes",
  "parent.name",
  "permalink_url",
  "start_on",
].join(",")

const REQUEST_TIMEOUT_MS = 30_000

// TYPES

/** One Asana API response envelope. */
type AsanaPage<T> = {
  /** Requested resource or page list. */
  data: T
  /** Pagination cursor when another page follows. */
  next_page?: { offset: string } | null
}

/** Raw task shape returned by Asana for `TASK_FIELDS`. */
type RawAsanaTask = {
  /** Task GID. */
  gid: string
  /** Task name. */
  name?: string
  /** Plain-text notes. */
  notes?: string
  /** Completion flag. */
  completed?: boolean
  /** Assignee object or null. */
  assignee?: { gid: string } | null
  /** Optional YYYY-MM-DD due date. */
  due_on?: string | null
  /** Optional YYYY-MM-DD start date. */
  start_on?: string | null
  /** Project memberships. */
  memberships?: { project?: { name?: string } | null }[]
  /** Parent task when this task is a subtask. */
  parent?: { name?: string } | null
  /** Canonical Asana link. */
  permalink_url: string
}
