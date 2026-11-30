import { expect, test } from "vitest"

import { selectAsanaTasks } from "../selectAsanaTasks.ts"
import type { AsanaTask } from "../types.ts"

const date = "2026-11-30"
const since = "2026-11-27"

test("keeps assigned tasks that are new, changed or due soon, and drops stale ones", () => {
  const result = selectAsanaTasks({
    assigned: [
      task({ name: "New today", created_at: "2026-11-30T09:00:00.000Z" }),
      task({ name: "Changed this weekend", modified_at: "2026-11-28T18:00:00.000Z" }),
      task({ name: "Due next week", due_on: "2026-12-07" }),
      task({ name: "Overdue for a year", due_on: "2025-10-17" }),
      task({ name: "Untouched since 2024" }),
    ],
    date,
    since,
    projects: [],
  })

  expect(result.assignedToHerb.map(item => item.name)).toEqual([
    "New today",
    "Changed this weekend",
    "Due next week",
  ])
})

test("lists every open project task, marks recent changes, and keeps recent completions", () => {
  const result = selectAsanaTasks({
    assigned: [],
    date,
    since,
    projects: [
      {
        gid: "1",
        name: "Family Meeting Agenda",
        tasks: [
          task({ name: "wills", section: "Nov 23, 2026" }),
          task({ name: "Julie & Roy", created_at: "2026-11-29T10:00:00.000Z" }),
          task({
            completed: true,
            completed_at: "2026-11-29T10:00:00.000Z",
            name: "Respond to Julie",
          }),
          task({ completed: true, completed_at: "2026-11-10T10:00:00.000Z", name: "Old item" }),
        ],
      },
    ],
  })

  const [project] = result.projects
  expect(project.openTasks.map(item => [item.name, item.section, item.changedRecently])).toEqual([
    ["wills", "Nov 23, 2026", false],
    ["Julie & Roy", "", true],
  ])
  expect(project.completedRecently.map(item => item.name)).toEqual(["Respond to Julie"])
  expect(project.url).toBe("https://app.asana.com/0/1/list")
})

/** Build an Asana task that is open and untouched since 2024 unless overridden. */
function task(
  /** Fields to override, with `section` naming the task's first section. */
  overrides: Partial<AsanaTask> & { section?: string },
): AsanaTask {
  const { section, ...fields } = overrides
  return {
    assignee: { name: "Herb Caudill" },
    completed: false,
    completed_at: null,
    created_at: "2024-05-10T09:00:00.000Z",
    created_by: { name: "Lynne McIntyre" },
    due_on: null,
    memberships: section ? [{ project: { name: "Project" }, section: { name: section } }] : [],
    modified_at: "2024-05-10T09:00:00.000Z",
    name: "Task",
    notes: "",
    permalink_url: "https://app.asana.com/1/1/task/1",
    ...fields,
  }
}
