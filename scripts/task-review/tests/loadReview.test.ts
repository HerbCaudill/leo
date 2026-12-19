import { expect, test } from "vitest"
import { loadReview } from "../loadReview.ts"
import type { BoardRecord, TasksClient } from "../../tasks-client/types.ts"

const now = new Date("2026-12-19T09:00:00Z")

test("lists unfinished, available tasks once each, in view order", async () => {
  const shared = task({
    id: ulid("2026-12-18"),
    title: "Starred",
    nextStep: { binId: "b", order: 0 },
  })
  const client = fakeClient({
    inbox: [
      task({ id: ulid("2026-12-18"), title: "Captured" }),
      task({ id: ulid("2026-12-17"), title: "Finished", status: "done" }),
    ],
    "next-steps": [{ kind: "bin", id: "b", name: "Today" } as BoardRecord, shared],
    active: [
      { kind: "project", id: "p", title: "House", url: "" },
      task({ id: ulid("2026-12-10"), title: "Later step", waiting: true }),
      shared,
    ],
  })
  const review = await loadReview({ views: ["inbox", "next-steps", "active"], client, now })
  expect(review.tasks.map(entry => [entry.title, entry.view])).toEqual([
    ["Captured", "inbox"],
    ["Starred", "next-steps"],
  ])
  expect(review.tasks[1]).toMatchObject({
    starred: true,
    bin: "Today",
    link: `https://tasks.herbcaudill.com/?task=${shared.id}`,
  })
})

test("dates each task from its ID and flags old or unprogressed work", async () => {
  const client = fakeClient({
    other: [
      task({ id: ulid("2026-12-17"), title: "Fresh" }),
      task({ id: ulid("2026-12-01"), title: "Old" }),
      task({ id: ulid("2026-09-29"), title: "Imported" }),
      task({
        id: ulid("2026-12-16"),
        title: "Reviewed",
        description:
          "Notes\n\nReviewed 2026-12-15: waiting on quote.\nReviewed 2026-12-17: still waiting.",
        project: { id: "p", title: "House" },
        effectiveTag: { id: "phone", name: "phone" },
      }),
    ],
  })
  const [fresh, old, imported, reviewed] = (await loadReview({ views: ["other"], client, now }))
    .tasks
  expect(fresh).toMatchObject({ ageDays: 2, migrated: false, stale: false, lastReview: null })
  expect(old).toMatchObject({ ageDays: 18, stale: true })
  expect(imported).toMatchObject({ migrated: true, stale: true })
  expect(reviewed).toMatchObject({
    project: "House",
    tag: "phone",
    lastReview: { date: "2026-12-17", note: "still waiting." },
    stale: true,
  })
})

/** Build an open task row as the views return it. */
function task(fields: Partial<BoardRecord> & { id: string; title: string }): BoardRecord {
  return {
    kind: "task",
    status: "open",
    description: "",
    projectId: null,
    project: null,
    tagId: null,
    effectiveTag: null,
    nextStep: null,
    hiddenUntil: null,
    waiting: false,
    url: `https://tasks.herbcaudill.com/?task=${fields.id}`,
    ...fields,
  }
}

/** Serve fixed views. */
function fakeClient(views: Record<string, BoardRecord[]>) {
  return { spaceId: "space", view: async (name: string) => views[name] ?? [] } as TasksClient
}

/** Encode a ULID whose timestamp is noon UTC on the given date. */
function ulid(date: string) {
  const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
  let time = Date.parse(`${date}T12:00:00Z`)
  let prefix = ""
  for (let i = 0; i < 10; i++) {
    prefix = alphabet[time % 32] + prefix
    time = Math.floor(time / 32)
  }
  return `${prefix}${String(++counter).padStart(16, "0")}`
}

let counter = 0
