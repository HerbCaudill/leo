import { describe, expect, test } from "vitest"

import { blockedRoutes } from "../blockedRoutes.ts"

const now = new Date("2026-12-12T22:00:00Z")
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
const assignment = (threadId: string, route: string, startedAt: string) => ({
  threadId,
  lane: "mini",
  route,
  startedAt,
})

describe("blockedRoutes", () => {
  test("blocks a route whose agent is running or finished within the last day", () => {
    const assignments = [
      assignment("running", "/a", hoursAgo(30)),
      assignment("done", "/b", hoursAgo(2)),
      assignment("old", "/c", hoursAgo(30)),
    ]
    const threads = [
      { threadId: "running", status: "running", settled: false },
      { threadId: "done", status: "completed", settled: true },
      { threadId: "old", status: "completed", settled: true },
    ]
    expect(blockedRoutes({ assignments, threads, now })).toEqual(new Set(["/a", "/b"]))
  })

  test("frees a route whose only recent agent failed or was interrupted", () => {
    const assignments = [
      assignment("failed", "/a", hoursAgo(2)),
      assignment("interrupted", "/b", hoursAgo(2)),
    ]
    const threads = [
      { threadId: "failed", status: "failed", settled: false },
      { threadId: "interrupted", status: "interrupted", settled: false },
    ]
    expect(blockedRoutes({ assignments, threads, now })).toEqual(new Set())
  })

  test("blocks a route for the day once two of its agents have failed", () => {
    const assignments = [
      assignment("first", "/a", hoursAgo(5)),
      assignment("second", "/a", hoursAgo(1)),
    ]
    const threads = [
      { threadId: "first", status: "failed", settled: false },
      { threadId: "second", status: "failed", settled: false },
    ]
    expect(blockedRoutes({ assignments, threads, now })).toEqual(new Set(["/a"]))
  })

  test("keeps blocking a recent route whose agent can't be found", () => {
    const assignments = [assignment("", "/a", hoursAgo(1)), assignment("gone", "/b", hoursAgo(1))]
    expect(blockedRoutes({ assignments, threads: [], now })).toEqual(new Set(["/a", "/b"]))
  })
})

test("allows legacy repair after a new-app agent finishes but never while it still owns the route", () => {
  const assignments = [
    assignment("done", "/done", hoursAgo(1)),
    assignment("busy", "/busy", hoursAgo(1)),
  ]
  const threads = [
    { threadId: "done", status: "completed", settled: true },
    { threadId: "busy", status: "running", settled: false },
  ]
  expect(blockedRoutes({ assignments, threads, now, target: "legacy" })).toEqual(new Set(["/busy"]))
})

test("leaves a route alone for three days after an agent wrote tests for it, but still allows repairs", () => {
  const assignments = [
    { ...assignment("done", "/a", hoursAgo(71)), target: "planned" as const },
    { ...assignment("older", "/b", hoursAgo(73)), target: "planned" as const },
  ]
  const threads = [
    { threadId: "done", status: "completed", settled: true },
    { threadId: "older", status: "completed", settled: true },
  ]
  expect(blockedRoutes({ assignments, threads, now, target: "planned" })).toEqual(new Set(["/a"]))
  expect(blockedRoutes({ assignments, threads, now, target: "new-app" })).toEqual(new Set())
})
