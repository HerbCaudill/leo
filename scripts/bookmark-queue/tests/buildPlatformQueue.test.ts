import { expect, test } from "vitest"
import { buildPlatformQueue } from "../buildPlatformQueue.ts"
import type { LiveBookmark, LogEntry } from "../types.ts"

test("queues live bookmarks with no decision, in live-list order, and surfaces outstanding work", () => {
  const queue = buildPlatformQueue({
    live: [
      bookmark("new-1"),
      bookmark("campaign"),
      bookmark("discarded-but-live"),
      bookmark("kept"),
      bookmark("deferred"),
      bookmark("new-2"),
      bookmark("redecided"),
    ],
    entries: [
      entry("redecided", { status: "deferred" }),
      entry("discarded-but-live", { removalPending: true }),
      entry("kept", { kept: true }),
      entry("deferred", { status: "deferred" }),
      entry("filed", { capturePending: true }),
      entry("gone"),
      entry("redecided"),
      entry("campaign", { status: "deferred" }),
    ],
    excluded: new Set(["campaign"]),
    gaps: [],
    warnings: [],
  })
  expect(queue.liveCount).toBe(7)
  expect(queue.undecided?.map(({ id }) => id)).toEqual(["new-1", "new-2"])
  expect(queue.undecided?.[0]).toEqual({
    id: "new-1",
    author: "Author of new-1",
    link: "https://example.com/new-1",
  })
  expect(queue.deferred).toEqual([
    { id: "deferred", entry: "Entry deferred", section: "Review", live: true },
  ])
  expect(queue.pendingCaptures).toEqual([
    { id: "filed", entry: "Entry filed", section: "Review", live: false },
  ])
  expect(queue.outstandingRemovals.map(({ id }) => id)).toEqual(["discarded-but-live", "redecided"])
})

test("reports no queue when the log can't be read, rather than treating every live post as new", () => {
  const queue = buildPlatformQueue({
    live: [bookmark("a")],
    entries: null,
    gaps: ["Log unreadable"],
    warnings: [],
  })
  expect(queue.undecided).toBeNull()
  expect(queue.liveCount).toBe(1)
  expect(queue.gaps).toEqual(["Log unreadable"])
})

test("still lists the log's outstanding work when the live list can't be read", () => {
  const queue = buildPlatformQueue({
    live: null,
    entries: [
      entry("pending-removal", { removalPending: true }),
      entry("removed"),
      entry("deferred", { status: "deferred" }),
    ],
    gaps: ["Live list unreadable"],
    warnings: [],
  })
  expect(queue.undecided).toBeNull()
  expect(queue.liveCount).toBeNull()
  expect(queue.outstandingRemovals).toEqual([
    { id: "pending-removal", entry: "Entry pending-removal", section: "Review", live: null },
  ])
  expect(queue.deferred.map(({ id, live }) => [id, live])).toEqual([["deferred", null]])
})

/** Build a live bookmark with a recognizable author and link. */
function bookmark(
  /** Post identity. */
  id: string,
): LiveBookmark {
  return { id, author: `Author of ${id}`, link: `https://example.com/${id}` }
}

/** Build a decided log entry, overriding any field. */
function entry(
  /** Post identity. */
  id: string,
  /** Fields that differ from a plain decision with its removal done. */
  overrides: Partial<LogEntry> = {},
): LogEntry {
  return {
    id,
    entry: `Entry ${id}`,
    section: "Review",
    status: "decided",
    kept: false,
    removalPending: false,
    capturePending: false,
    ...overrides,
  }
}
