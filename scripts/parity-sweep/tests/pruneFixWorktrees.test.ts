import { mkdtempSync, mkdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test } from "vitest"

import { pruneFixWorktrees, selectPrunableWorktreeAssignments } from "../pruneFixWorktrees.ts"

const createdRoots: string[] = []

const makeTempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), "leo-prune-wt-test-"))
  createdRoots.push(root)
  return root
}

afterEach(() => {
  for (const root of createdRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe("selectPrunableWorktreeAssignments", () => {
  test("selects settled, failed, or cancelled fix assignments that are not active or already cleaned", () => {
    const assignments = [
      { threadId: "t-running", lane: "mini", route: "/a", startedAt: "2026-12-08T08:00:00Z" },
      { threadId: "t-settled", lane: "mini", route: "/b", startedAt: "2026-12-08T05:00:00Z" },
      { threadId: "t-failed", lane: "mini", route: "/c", startedAt: "2026-12-08T02:00:00Z" },
      {
        threadId: "t-already-cleaned",
        lane: "mini",
        route: "/d",
        startedAt: "2026-12-08T01:00:00Z",
        worktreeCleaned: true,
      },
      { threadId: "t-unsettled", lane: "mini", route: "/e", startedAt: "2026-12-08T04:00:00Z" },
      { threadId: "", lane: "mini", route: "/f", startedAt: "2026-12-08T01:00:00Z" },
    ]
    const threads = [
      { threadId: "t-running", status: "running", settled: false },
      { threadId: "t-settled", status: "completed", settled: true },
      { threadId: "t-failed", status: "failed", settled: false },
      { threadId: "t-already-cleaned", status: "completed", settled: true },
      { threadId: "t-unsettled", status: "completed", settled: false },
    ]

    expect(
      selectPrunableWorktreeAssignments({ assignments, threads }).map(a => a.threadId),
    ).toEqual(["t-settled", "t-failed"])
  })

  test("skips threads that are no longer in the thread list", () => {
    const assignments = [
      { threadId: "t-missing", lane: "mini", route: "/a", startedAt: "2026-12-05T08:00:00Z" },
    ]

    expect(selectPrunableWorktreeAssignments({ assignments, threads: [] })).toEqual([])
  })
})

describe("pruneFixWorktrees", () => {
  test("removes worktrees inside worktreesRoot, refuses paths outside it, and marks missing ones cleaned", async () => {
    const root = makeTempRoot()
    const worktreesRoot = join(root, "worktrees")
    const insideWorktree = join(worktreesRoot, "wt-settled")
    const outsideWorktree = join(root, "outside")
    mkdirSync(insideWorktree, { recursive: true })
    mkdirSync(outsideWorktree, { recursive: true })

    const worktreeByThread: Record<string, string | null> = {
      "t-inside": insideWorktree,
      "t-outside": outsideWorktree,
      "t-missing": null,
    }
    const removed: string[] = []

    const result = await pruneFixWorktrees({
      assignments: [
        { threadId: "t-inside", lane: "mini", route: "/a", startedAt: "2026-12-08T01:00:00Z" },
        { threadId: "t-outside", lane: "mini", route: "/b", startedAt: "2026-12-08T01:00:00Z" },
        { threadId: "t-missing", lane: "mini", route: "/c", startedAt: "2026-12-08T01:00:00Z" },
      ],
      threads: [
        { threadId: "t-inside", status: "completed", settled: true },
        { threadId: "t-outside", status: "completed", settled: true },
        { threadId: "t-missing", status: "failed", settled: false },
      ],
      worktreesRoot,
      repositoryRoot: join(root, "repo"),
      inspectWorktreePath: async threadId => worktreeByThread[threadId] ?? null,
      removeWorktree: path => {
        removed.push(path)
        return true
      },
    })

    expect(removed).toEqual([insideWorktree])
    expect(result.removedPaths).toEqual([insideWorktree])
    expect(result.assignments.map(a => [a.threadId, a.worktreeCleaned ?? false])).toEqual([
      ["t-inside", true],
      ["t-outside", false],
      ["t-missing", true],
    ])
  })

  test("caps physical removals per run with maxRemovals so a backlog cannot stall the heartbeat", async () => {
    const root = makeTempRoot()
    const worktreesRoot = join(root, "worktrees")
    const wt1 = join(worktreesRoot, "wt-1")
    const wt2 = join(worktreesRoot, "wt-2")
    mkdirSync(wt1, { recursive: true })
    mkdirSync(wt2, { recursive: true })

    const worktreeByThread: Record<string, string> = { "t-1": wt1, "t-2": wt2 }
    const removed: string[] = []

    const result = await pruneFixWorktrees({
      assignments: [
        { threadId: "t-1", lane: "mini", route: "/a", startedAt: "2026-12-08T01:00:00Z" },
        { threadId: "t-2", lane: "mini", route: "/b", startedAt: "2026-12-08T02:00:00Z" },
      ],
      threads: [
        { threadId: "t-1", status: "completed", settled: true },
        { threadId: "t-2", status: "completed", settled: true },
      ],
      worktreesRoot,
      repositoryRoot: join(root, "repo"),
      inspectWorktreePath: async threadId => worktreeByThread[threadId] ?? null,
      removeWorktree: path => {
        removed.push(path)
        return true
      },
      maxRemovals: 1,
    })

    expect(removed).toEqual([wt1])
    expect(result.assignments.map(a => [a.threadId, a.worktreeCleaned ?? false])).toEqual([
      ["t-1", true],
      ["t-2", false],
    ])
  })
})
