import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, expect, test, vi } from "vitest"
import type { BoardRecord, TasksClient, TasksResolveResult } from "../../tasks-client/types.ts"
import { syncAsanaMirror } from "../syncAsanaMirror.ts"
import type { AsanaClient, AsanaMirrorTask, MirrorState } from "../types.ts"

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

test("dry-run plans creations and future start_on hides without writing to Asana, Tasks, or disk", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([
    makeAsanaTask({ gid: "100", name: "Due soon", dueOn: "2026-12-10", startOn: null }),
    makeAsanaTask({ gid: "200", name: "Starts later", startOn: "2026-12-20" }),
  ])
  const tasks = makeFakeTasks()

  const result = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
    dryRun: true,
  })

  expect(result.dryRun).toBe(true)
  expect(result.errors).toEqual([])
  expect(result.actions.map(action => [action.kind, action.asanaGid])).toEqual([
    ["create-in-tasks", "100"],
    ["create-in-tasks", "200"],
    ["hide-in-tasks", "200"],
  ])
  expect(tasks.writes).toEqual([])
  expect(asana.setCompletedCalls).toEqual([])
  expect(existsSync(statePath)).toBe(false)
})

test("mirrors open tasks into Inbox, hides only on future start_on, and preserves later Tasks edits", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([
    makeAsanaTask({
      gid: "100",
      name: "  Send contract  ",
      dueOn: "2026-12-10",
      startOn: "2026-12-02",
      projects: ["Spanish Citizenship"],
      notes: "Original Asana notes",
    }),
    makeAsanaTask({
      gid: "200",
      name: "Start next week",
      startOn: "2026-12-09",
    }),
  ])
  const tasks = makeFakeTasks()

  const first = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })

  expect(first.errors).toEqual([])
  const t100 = tasks.findBySourceId("capture:asana:100")!
  const t200 = tasks.findBySourceId("capture:asana:200")!
  expect(t100.title).toBe("Send contract")
  expect(t100.status).toBe("inbox")
  expect(t100.hiddenUntil).toBeNull()
  expect(t100.description).toContain("Asana: https://app.asana.com/0/1/100")
  expect(t100.description).toContain("Due: 2026-12-10")
  expect(t100.description).toContain("Original Asana notes")
  expect(t200.hiddenUntil).toBe("2026-12-09")

  // Herb renames and edits the task in Tasks, while Asana also changes its name/notes.
  t100.title = "Herb custom actionable title"
  t100.description = "Herb custom notes"
  asana.tasks.get("100")!.name = "Renamed in Asana"
  asana.tasks.get("100")!.notes = "Edited in Asana"

  const second = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })

  expect(second.actions).toEqual([])
  expect(second.errors).toEqual([])
  expect(t100.title).toBe("Herb custom actionable title")
  expect(t100.description).toBe("Herb custom notes")
})

test("syncs completions and reopens two-way, handles unassignment, and avoids extra Asana reads at steady state", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([
    makeAsanaTask({ gid: "1", name: "Complete in Tasks" }),
    makeAsanaTask({ gid: "2", name: "Complete in Asana" }),
    makeAsanaTask({ gid: "3", name: "Reassigned to Lynne" }),
  ])
  const tasks = makeFakeTasks()

  await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })

  // 1) Herb completes task 1 in Tasks; 2) Asana completes task 2; 3) Asana reassigns task 3.
  tasks.findBySourceId("capture:asana:1")!.status = "done"
  asana.tasks.get("2")!.completed = true
  asana.tasks.get("3")!.assigneeGid = "lynne"

  const run2 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })

  expect(run2.errors).toEqual([])
  expect(run2.actions.map(action => [action.kind, action.asanaGid])).toEqual([
    ["complete-in-asana", "1"],
    ["complete-in-tasks", "2"],
    ["complete-in-tasks", "3"],
  ])
  expect(asana.tasks.get("1")!.completed).toBe(true)
  expect(tasks.findBySourceId("capture:asana:2")!.status).toBe("done")
  expect(tasks.findBySourceId("capture:asana:3")!.status).toBe("done")
  // Task 3 was unassigned in Asana, never completed in Asana.
  expect(asana.tasks.get("3")!.completed).toBe(false)

  // Steady-state pass: zero getTask calls because all three are already closed on both sides.
  asana.getTaskCalls.length = 0
  const steady = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(steady.actions).toEqual([])
  expect(asana.getTaskCalls).toEqual([])

  // Reopen task 1 in Tasks -> reopens in Asana; reassign task 3 back in Asana -> reopens in Tasks.
  tasks.findBySourceId("capture:asana:1")!.status = "open"
  asana.tasks.get("3")!.assigneeGid = "me"

  const run4 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(run4.actions.map(action => [action.kind, action.asanaGid])).toEqual([
    ["reopen-in-asana", "1"],
    ["reopen-in-tasks", "3"],
  ])
  expect(asana.tasks.get("1")!.completed).toBe(false)
  expect(tasks.findBySourceId("capture:asana:3")!.status).toBe("open")
})

test("respects Tasks deletions forever without modifying Asana or recreating the mirror", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([makeAsanaTask({ gid: "404", name: "Delete me in Tasks" })])
  const tasks = makeFakeTasks()

  await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  tasks.deleteBySourceId("capture:asana:404")

  const run2 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(run2.actions.map(action => action.kind)).toEqual(["mark-deleted-in-tasks"])
  expect(asana.tasks.get("404")!.completed).toBe(false)
  expect(asana.setCompletedCalls).toEqual([])

  // Subsequent runs remain quiet and never recreate the deleted task.
  const run3 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(run3.actions).toEqual([])
  expect(tasks.findBySourceId("capture:asana:404")).toBeUndefined()
})

test("follows task-to-project promotions: completes Asana when project finishes, skips auto-closing project from Asana", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([
    makeAsanaTask({ gid: "p1", name: "Big initiative 1" }),
    makeAsanaTask({ gid: "p2", name: "Big initiative 2" }),
  ])
  const tasks = makeFakeTasks()

  await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  const proj1 = tasks.promoteToProject("capture:asana:p1")
  const proj2 = tasks.promoteToProject("capture:asana:p2")

  proj1.status = "done"
  asana.tasks.get("p2")!.completed = true

  const run2 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })

  expect(run2.actions.map(action => [action.kind, action.asanaGid])).toEqual([
    ["complete-in-asana", "p1"],
    ["skip-promoted-project", "p2"],
  ])
  expect(asana.tasks.get("p1")!.completed).toBe(true)
  expect(proj2.status).toBe("active")
})

test("retains pendingTasksOp on uncertain writes and clears it on definite pre-write rejections", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([
    makeAsanaTask({ gid: "u1", name: "Uncertain complete" }),
    makeAsanaTask({ gid: "c1", name: "Conflict complete" }),
  ])
  const tasks = makeFakeTasks()

  await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })

  asana.tasks.get("u1")!.completed = true
  asana.tasks.get("c1")!.completed = true
  tasks.failNextWrite(
    "complete",
    new Error("Tasks reply lost; inspect request asana-mirror:u1:complete:1"),
  )
  tasks.failNextWrite("complete", new Error("Tasks conflict; request asana-mirror:c1:complete:1"))

  const run2 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(run2.errors).toHaveLength(2)

  const persisted = JSON.parse(readFileSync(statePath, "utf8")) as MirrorState
  expect(persisted.entries["u1"]!.pendingTasksOp?.command).toBe("complete")
  expect(persisted.entries["c1"]!.pendingTasksOp).toBeUndefined()

  // Next run refuses to replay u1 without inspection, while c1 recovers cleanly.
  const run3 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(run3.errors).toHaveLength(1)
  expect(run3.errors[0]).toContain("Uncertain prior Tasks write")
  expect(run3.actions.map(action => [action.kind, action.asanaGid])).toEqual([
    ["complete-in-tasks", "c1"],
  ])
  expect(tasks.findBySourceId("capture:asana:c1")!.status).toBe("done")
})

test("adopts an already-existing Tasks record when state is empty without duplicating it", async () => {
  const { statePath, descriptionsPath } = makeTempPaths()
  const asana = makeFakeAsana([makeAsanaTask({ gid: "exist", name: "Already captured" })])
  const tasks = makeFakeTasks()
  tasks.seed({
    kind: "task",
    id: "task-existing",
    title: "Already captured (edited)",
    description: "Existing notes",
    status: "open",
    sourceId: "capture:asana:exist",
    creationKey: "capture:asana:exist",
    availability: "available",
    url: "https://tasks.herbcaudill.com/?task=task-existing",
  })

  const run1 = await syncAsanaMirror({
    asana: asana.client,
    tasks: tasks.client,
    statePath,
    descriptionsPath,
    today: "2026-12-02",
  })
  expect(run1.actions.map(action => action.kind)).toEqual(["adopt-existing"])
  expect(tasks.writes).toEqual([])
})

// HELPERS

function makeTempPaths() {
  const dir = mkdtempSync(join(tmpdir(), "asana-mirror-test-"))
  tempDirs.push(dir)
  return {
    statePath: join(dir, "asana-mirror.json"),
    descriptionsPath: join(dir, "descriptions"),
  }
}

function makeAsanaTask(overrides: Partial<AsanaMirrorTask> & { gid: string }): AsanaMirrorTask {
  return {
    name: `Task ${overrides.gid}`,
    notes: "",
    completed: false,
    assigneeGid: "me",
    dueOn: null,
    startOn: null,
    projects: [],
    parentName: null,
    permalinkUrl: `https://app.asana.com/0/1/${overrides.gid}`,
    ...overrides,
  }
}

function makeFakeAsana(initial: AsanaMirrorTask[]) {
  const tasks = new Map(initial.map(task => [task.gid, { ...task }]))
  const getTaskCalls: string[] = []
  const setCompletedCalls: { gid: string; completed: boolean }[] = []

  const client: AsanaClient = {
    getCurrentUser: vi.fn(async () => ({ gid: "me", workspaces: [{ gid: "ws-1" }] })),
    listAssignedOpenTasks: vi.fn(async () =>
      [...tasks.values()]
        .filter(task => !task.completed && task.assigneeGid === "me")
        .map(t => ({ ...t })),
    ),
    getTask: vi.fn(async gid => {
      getTaskCalls.push(gid)
      const task = tasks.get(gid)
      return task ? { ...task } : null
    }),
    setCompleted: vi.fn(async (gid, completed) => {
      setCompletedCalls.push({ gid, completed })
      const task = tasks.get(gid)
      if (!task) throw new Error(`404 ${gid}`)
      task.completed = completed
      return { ...task }
    }),
  }

  return { client, tasks, getTaskCalls, setCompletedCalls }
}

function makeFakeTasks() {
  const records = new Map<string, BoardRecord>()
  const tombstones = new Map<string, BoardRecord>()
  const writes: { command: string; input: Record<string, unknown>; requestId: string }[] = []
  const queuedFailures = new Map<string, Error[]>()
  let nextId = 1

  const findBySourceId = (sourceId: string) =>
    [...records.values()].find(record => record.sourceId === sourceId)

  const client: TasksClient = {
    spaceId: "space-test",
    view: async () => [],
    attempt: async () => {
      throw new Error("Not used by the mirror")
    },
    async list(kind) {
      return [...records.values()].filter(record => record.kind === kind).map(r => ({ ...r }))
    },
    async get(kind, id) {
      const record = records.get(`${kind}:${id}`)
      if (!record) throw new Error(`Tasks target deleted`)
      return { ...record }
    },
    async resolve(sourceId): Promise<TasksResolveResult> {
      const live = findBySourceId(sourceId)
      if (live) return { resolution: "available", record: { ...live } }
      const dead = tombstones.get(sourceId)
      if (dead) return { resolution: "deleted", record: { ...dead } }
      return { resolution: "unknown", record: null }
    },
    async write(command, input, requestId) {
      writes.push({ command, input, requestId })
      const failures = queuedFailures.get(command)
      if (failures && failures.length > 0) throw failures.shift()!

      if (command === "capture") {
        const eventKey = String(input.eventKey)
        const id = `task-${nextId++}`
        const record: BoardRecord = {
          kind: "task",
          id,
          title: String(input.title),
          description: "",
          status: "inbox",
          hiddenUntil: null,
          sourceId: `capture:${eventKey}`,
          creationKey: `capture:${eventKey}`,
          deleted: false,
          availability: "available",
          url: `https://tasks.herbcaudill.com/?task=${id}`,
        }
        records.set(`task:${id}`, record)
        return { status: "saved", createdIds: [id], affectedIds: [id], records: [{ ...record }] }
      }

      if (command === "save-description") {
        const key = `${String(input.target)}:${String(input.id)}`
        const record = records.get(key)
        if (!record) throw new Error("missing record")
        record.description = String(input.text)
        return { status: "saved", affectedIds: [record.id], records: [{ ...record }] }
      }

      if (command === "hide-until") {
        const record = records.get(`task:${String(input.taskId)}`)
        if (!record) throw new Error("missing task")
        record.hiddenUntil = String(input.date)
        return { status: "saved", affectedIds: [record.id], records: [{ ...record }] }
      }

      if (command === "complete") {
        const record = records.get(`task:${String(input.taskId)}`)
        if (!record) throw new Error("missing task")
        record.status = "done"
        return { status: "saved", affectedIds: [record.id], records: [{ ...record }] }
      }

      if (command === "reopen-task") {
        const record = records.get(`task:${String(input.taskId)}`)
        if (!record) throw new Error("missing task")
        record.status = "open"
        return { status: "saved", affectedIds: [record.id], records: [{ ...record }] }
      }

      throw new Error(`Unsupported command ${command}`)
    },
  }

  return {
    client,
    writes,
    findBySourceId,
    seed(record: BoardRecord) {
      records.set(`${record.kind}:${record.id}`, { ...record })
    },
    deleteBySourceId(sourceId: string) {
      const record = findBySourceId(sourceId)
      if (!record) return
      records.delete(`${record.kind}:${record.id}`)
      tombstones.set(sourceId, { ...record, deleted: true })
    },
    promoteToProject(sourceId: string): BoardRecord {
      const task = findBySourceId(sourceId)!
      records.delete(`task:${task.id}`)
      const project: BoardRecord = {
        kind: "project",
        id: `project-${nextId++}`,
        title: task.title,
        description: task.description,
        status: "active",
        sourceId,
        deleted: false,
        availability: "available",
        url: `https://tasks.herbcaudill.com/?project=project-${nextId - 1}`,
      }
      records.set(`project:${project.id}`, project)
      return project
    },
    failNextWrite(command: string, error: Error) {
      const list = queuedFailures.get(command) ?? []
      list.push(error)
      queuedFailures.set(command, list)
    },
  }
}
