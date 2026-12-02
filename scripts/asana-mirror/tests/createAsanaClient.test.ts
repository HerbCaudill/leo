import { expect, test, vi } from "vitest"
import { createAsanaClient } from "../createAsanaClient.ts"

test("paginates assigned open tasks, normalizes fields, handles 404 on getTask, and verifies setCompleted", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      jsonResponse({
        data: { gid: "me-1", workspaces: [{ gid: "ws-1" }] },
      }),
    )
    .mockResolvedValueOnce(
      jsonResponse({
        data: [
          {
            gid: "t1",
            name: "First task",
            notes: "Hello",
            completed: false,
            assignee: { gid: "me-1" },
            due_on: "2026-12-05",
            start_on: null,
            memberships: [{ project: { name: "Spanish Citizenship" } }],
            parent: null,
            permalink_url: "https://app.asana.com/0/1/t1",
          },
        ],
        next_page: { offset: "page-2" },
      }),
    )
    .mockResolvedValueOnce(
      jsonResponse({
        data: [
          {
            gid: "t2",
            name: "Subtask",
            notes: "",
            completed: false,
            assignee: { gid: "me-1" },
            due_on: null,
            start_on: "2026-12-10",
            memberships: [],
            parent: { name: "Parent task" },
            permalink_url: "https://app.asana.com/0/1/t2",
          },
        ],
        next_page: null,
      }),
    )
    .mockResolvedValueOnce(new Response("Not found", { status: 404 }))
    .mockResolvedValueOnce(
      jsonResponse({
        data: {
          gid: "t1",
          name: "First task",
          notes: "Hello",
          completed: true,
          assignee: { gid: "me-1" },
          due_on: "2026-12-05",
          start_on: null,
          memberships: [{ project: { name: "Spanish Citizenship" } }],
          parent: null,
          permalink_url: "https://app.asana.com/0/1/t1",
        },
      }),
    )

  const client = createAsanaClient({
    token: "pat-test",
    fetch: fetchMock as unknown as typeof fetch,
  })
  expect(await client.getCurrentUser()).toEqual({ gid: "me-1", workspaces: [{ gid: "ws-1" }] })

  const open = await client.listAssignedOpenTasks("ws-1")
  expect(open).toHaveLength(2)
  expect(open[0]).toMatchObject({ gid: "t1", projects: ["Spanish Citizenship"], parentName: null })
  expect(open[1]).toMatchObject({ gid: "t2", projects: [], parentName: "Parent task" })

  expect(await client.getTask("missing")).toBeNull()
  expect((await client.setCompleted("t1", true)).completed).toBe(true)

  const putInit = fetchMock.mock.calls[4]![1] as RequestInit
  expect(putInit.method).toBe("PUT")
  expect(putInit.body).toBe(JSON.stringify({ data: { completed: true } }))
})

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  })
}
