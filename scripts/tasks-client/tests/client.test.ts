import { expect, test, vi } from "vitest"
import { createTasksClient } from "../createTasksClient.ts"

const metadata = { spaceId: "space", timezone: "Europe/Madrid", observedAt: "2026-09-30T10:00:00Z" }
const response = (result: unknown) => ({ status: "ok", metadata, result })

test("follows every board page and rejects a wrong space before returning data", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(response({ items: [{ kind: "task", id: "one" }], continuation: "next" }))
    .mockResolvedValueOnce(response({ items: [{ kind: "task", id: "two" }], continuation: null }))
  const client = createTasksClient({ spaceId: "space", run })
  expect(await client.list("task")).toHaveLength(2)
  expect(run.mock.calls[1][1]).toMatchObject({ continuation: "next" })
  run.mockResolvedValueOnce({
    ...response({ items: [] }),
    metadata: { ...metadata, spaceId: "other" },
  })
  await expect(client.list("task")).rejects.toThrow("space")
})

test("does not turn unavailable or ambiguous reads into empty results", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce({ status: "unavailable", metadata })
    .mockResolvedValueOnce(response({ resolution: "ambiguous", items: [] }))
  const client = createTasksClient({ spaceId: "space", run })
  await expect(client.list("task")).rejects.toThrow("unavailable")
  await expect(client.get("task", "old")).rejects.toThrow("ambiguous")
})

test("preserves the original write identity and inspects an uncertain receipt without blindly retrying", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce({ status: "ok", metadata })
    .mockResolvedValueOnce({ status: "unconfirmed", metadata })
    .mockResolvedValueOnce({ status: "unconfirmed", metadata, receipt: { phase: "dispatched" } })
  const client = createTasksClient({ spaceId: "space", run })
  await expect(
    client.write("capture", { title: "Call", eventKey: "event" }, "request"),
  ).rejects.toThrow("request")
  expect(run.mock.calls.map(call => call[0])).toEqual(["status", "capture", "inspect"])
  expect(run.mock.calls[2][2]).toBe("request")
})

test("refuses a write before dispatch when the service is bound to another space", async () => {
  const run = vi
    .fn()
    .mockResolvedValue({ status: "ok", metadata: { ...metadata, spaceId: "other" } })
  const client = createTasksClient({ spaceId: "space", run })
  await expect(
    client.write("capture", { title: "Call", eventKey: "event" }, "request"),
  ).rejects.toThrow("before write")
  expect(run.mock.calls.map(call => call[0])).toEqual(["status"])
})

test("follows an explicit task promotion while leaving ordinary deletion actionable", async () => {
  const project = {
    kind: "project",
    id: "project",
    availability: "available",
    title: "Outcome",
    url: "url",
  }
  const run = vi
    .fn()
    .mockResolvedValueOnce(
      response({
        resolution: "deleted",
        items: [{ kind: "task", id: "task", deleted: true, promotedToProjectId: "project" }],
      }),
    )
    .mockResolvedValueOnce(response({ resolution: "available", items: [project] }))
    .mockResolvedValueOnce(
      response({ resolution: "deleted", items: [{ kind: "task", id: "other", deleted: true }] }),
    )
  const client = createTasksClient({ spaceId: "space", run })
  expect(await client.get("task", "task")).toEqual({
    ...project,
    url: "https://tasks.herbcaudill.com/?project=project",
  })
  await expect(client.get("task", "other")).rejects.toThrow("deleted")
})

test("returns canonical public links instead of deployment hostnames", async () => {
  const deployment = (query: string) => `https://tasks-sigma-seven.vercel.app/?${query}`
  const run = vi
    .fn()
    .mockResolvedValueOnce(
      response({
        items: [
          { kind: "task", id: "one", url: deployment("task=one") },
          { kind: "project", id: "two", url: deployment("project=two") },
        ],
      }),
    )
    .mockResolvedValueOnce({ status: "ok", metadata })
    .mockResolvedValueOnce({
      status: "saved",
      metadata,
      result: { records: [{ kind: "task", id: "three", url: deployment("task=three") }] },
    })
  const client = createTasksClient({ spaceId: "space", run })
  expect((await client.list("task")).map(record => record.url)).toEqual([
    "https://tasks.herbcaudill.com/?task=one",
    "https://tasks.herbcaudill.com/?project=two",
  ])
  expect(
    (await client.write("capture", { title: "Call", eventKey: "e" }, "r")).records?.[0]?.url,
  ).toBe("https://tasks.herbcaudill.com/?task=three")
})

test("resolves provenance to available, deleted, or unknown and rejects ambiguous lookups", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(
      response({
        resolution: "available",
        items: [
          {
            kind: "task",
            id: "task-1",
            title: "Task",
            availability: "available",
            url: "https://tasks-sigma-seven.vercel.app/?task=task-1",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(
      response({
        resolution: "deleted",
        items: [{ kind: "task", id: "task-2", title: "Gone", deleted: true, url: "u" }],
      }),
    )
    .mockResolvedValueOnce(response({ resolution: "unknown", items: [] }))
    .mockResolvedValueOnce(response({ resolution: "ambiguous", items: [] }))
  const client = createTasksClient({ spaceId: "space", run })

  const found = await client.resolve("capture:asana:1")
  expect(found.resolution).toBe("available")
  expect(found.record?.url).toBe("https://tasks.herbcaudill.com/?task=task-1")

  const deleted = await client.resolve("capture:asana:2")
  expect(deleted.resolution).toBe("deleted")
  expect(deleted.record?.id).toBe("task-2")

  expect(await client.resolve("capture:asana:3")).toEqual({ resolution: "unknown", record: null })
  await expect(client.resolve("capture:asana:4")).rejects.toThrow("ambiguous")
})

test("follows every page of a view and restarts when the result set changes", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce(response({ items: [{ kind: "task", id: "one" }], continuation: "a" }))
    .mockResolvedValueOnce({ status: "conflict", metadata })
    .mockResolvedValueOnce(response({ items: [{ kind: "task", id: "one" }], continuation: "b" }))
    .mockResolvedValueOnce(response({ items: [{ kind: "task", id: "two" }], continuation: null }))
  const client = createTasksClient({ spaceId: "space", run })
  expect((await client.view("inbox")).map(record => record.id)).toEqual(["one", "two"])
  expect(run.mock.calls.map(call => [call[0], call[1]])).toEqual([
    ["inbox", { limit: 200 }],
    ["inbox", { limit: 200, continuation: "a" }],
    ["inbox", { limit: 200 }],
    ["inbox", { limit: 200, continuation: "b" }],
  ])
})

test("reports conflicting, invalid and uncertain writes as outcomes instead of throwing", async () => {
  const ready = { status: "ok", metadata }
  const run = vi
    .fn()
    .mockResolvedValueOnce(ready)
    .mockResolvedValueOnce({
      status: "conflict",
      metadata,
      result: { status: "conflict", message: "Reviewed values changed" },
    })
    .mockResolvedValueOnce(ready)
    .mockResolvedValueOnce({ status: "invalid", message: "Bad shape" })
    .mockResolvedValueOnce(ready)
    .mockResolvedValueOnce({ status: "unconfirmed", metadata })
    .mockResolvedValueOnce({ status: "ok", metadata, receipt: { phase: "dispatched" } })
  const client = createTasksClient({ spaceId: "space", run })
  expect(await client.attempt("complete", { taskId: "t" }, "r1")).toMatchObject({
    outcome: "conflict",
    message: "Reviewed values changed",
  })
  expect(await client.attempt("complete", { taskId: "t" }, "r2")).toMatchObject({
    outcome: "invalid",
    message: "Bad shape",
  })
  expect(await client.attempt("complete", { taskId: "t" }, "r3")).toMatchObject({
    outcome: "unconfirmed",
    inspection: { receipt: { phase: "dispatched" } },
  })
  expect(run.mock.calls.at(-1)).toEqual(["inspect", {}, "r3"])
})
