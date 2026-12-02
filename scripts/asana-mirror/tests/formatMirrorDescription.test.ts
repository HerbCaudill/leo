import { expect, test } from "vitest"
import { formatMirrorDescription } from "../formatMirrorDescription.ts"
import type { AsanaMirrorTask } from "../types.ts"

const baseTask: AsanaMirrorTask = {
  gid: "123",
  name: "Check BuscaCita",
  notes: "Check both remaining searches.\n\nUse NIE numbers.",
  completed: false,
  assigneeGid: "me",
  dueOn: "2026-12-05",
  startOn: "2026-12-03",
  projects: ["Spanish Citizenship"],
  parentName: null,
  permalinkUrl: "https://app.asana.com/0/1/123",
}

test("formats project, due date, start date, permalink, and notes", () => {
  expect(formatMirrorDescription(baseTask)).toBe(
    [
      "Asana: https://app.asana.com/0/1/123",
      "Project: Spanish Citizenship",
      "Due: 2026-12-05",
      "Start: 2026-12-03",
      "",
      "Check both remaining searches.",
      "",
      "Use NIE numbers.",
    ].join("\n"),
  )
})

test("formats subtask parent when a task has no project membership and omits empty notes", () => {
  expect(
    formatMirrorDescription({
      ...baseTask,
      projects: [],
      parentName: "Annual security review",
      dueOn: null,
      startOn: null,
      notes: "   ",
    }),
  ).toBe(["Asana: https://app.asana.com/0/1/123", "Subtask of: Annual security review"].join("\n"))
})
