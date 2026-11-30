import { describe, expect, test, vi } from "vitest"

import { MORNING_BRIEFING_LANES } from "../constants.ts"
import { runMorningBriefingPipeline } from "../runMorningBriefingPipeline.ts"
import type { MorningBriefingGatherResult } from "../types.ts"

describe("runMorningBriefingPipeline", () => {
  test("gathers all lanes concurrently and publishes the same final markdown to both outputs", async () => {
    const startedLanes: string[] = []
    const releases = new Map<string, () => void>()
    const gathered = MORNING_BRIEFING_LANES.map(lane => createGatherResult(lane.key))
    const synthesizedMarkdown = "## Daily briefing\n\n### Sources\n\nComplete.\n"
    const finalMarkdown = `${synthesizedMarkdown}\n### New tasks\n\n- [Reply to Ann](https://tasks.google.com/task/new-task?sa=6)\n`
    const publishDailyNote = vi.fn().mockResolvedValue(undefined)
    const presentInT3 = vi.fn().mockResolvedValue(undefined)

    const runPromise = runMorningBriefingPipeline({
      gatherLane: lane => {
        startedLanes.push(lane.key)
        return new Promise(resolve =>
          releases.set(lane.key, () => resolve(createGatherResult(lane.key))),
        )
      },
      lanes: MORNING_BRIEFING_LANES,
      createTasks: vi.fn().mockResolvedValue({
        created: [
          {
            notes: "From the morning briefing",
            title: "Reply to Ann",
            url: "https://tasks.google.com/task/new-task?sa=6",
          },
        ],
        deferred: [],
      }),
      finalize: vi.fn().mockResolvedValue(finalMarkdown),
      publish: true,
      processInbox: vi.fn().mockResolvedValue(undefined),
      prepare: vi.fn().mockResolvedValue(undefined),
      presentInT3,
      publishDailyNote,
      synthesize: vi.fn().mockResolvedValue({
        markdown: synthesizedMarkdown,
        newTasks: [{ notes: "From the morning briefing", title: "Reply to Ann" }],
      }),
    })

    await vi.waitFor(() => expect(startedLanes).toHaveLength(MORNING_BRIEFING_LANES.length))
    MORNING_BRIEFING_LANES.forEach(lane => releases.get(lane.key)?.())

    await expect(runPromise).resolves.toBe(finalMarkdown)
    expect(gathered).toHaveLength(MORNING_BRIEFING_LANES.length)
    expect(publishDailyNote).toHaveBeenCalledWith(finalMarkdown)
    expect(presentInT3).toHaveBeenCalledWith(finalMarkdown)
    expect(publishDailyNote.mock.invocationCallOrder[0]).toBeLessThan(
      presentInT3.mock.invocationCallOrder[0]!,
    )
  })

  test("does not publish when synthesis fails", async () => {
    const publishDailyNote = vi.fn()
    const presentInT3 = vi.fn()

    await expect(
      runMorningBriefingPipeline({
        gatherLane: async lane => createGatherResult(lane.key),
        lanes: MORNING_BRIEFING_LANES,
        createTasks: vi.fn(),
        finalize: vi.fn(),
        publish: true,
        processInbox: vi.fn().mockResolvedValue(undefined),
        prepare: vi.fn().mockResolvedValue(undefined),
        presentInT3,
        publishDailyNote,
        synthesize: vi.fn().mockRejectedValue(new Error("invalid synthesis")),
      }),
    ).rejects.toThrow("invalid synthesis")

    expect(publishDailyNote).not.toHaveBeenCalled()
    expect(presentInT3).not.toHaveBeenCalled()
  })

  test("waits for sibling gatherers to stop before rejecting", async () => {
    let releaseSibling: () => void = () => undefined
    let rejected = false
    const publishDailyNote = vi.fn()

    const runPromise = runMorningBriefingPipeline({
      gatherLane: lane => {
        if (lane.key === "schedule") return Promise.reject(new Error("schedule failed"))
        if (lane.key === "communications")
          return new Promise(resolve => {
            releaseSibling = () => resolve(createGatherResult(lane.key))
          })
        return Promise.resolve(createGatherResult(lane.key))
      },
      lanes: MORNING_BRIEFING_LANES,
      createTasks: vi.fn(),
      finalize: vi.fn(),
      publish: true,
      processInbox: vi.fn().mockResolvedValue(undefined),
      prepare: vi.fn().mockResolvedValue(undefined),
      presentInT3: vi.fn(),
      publishDailyNote,
      synthesize: vi.fn(),
    })
    void runPromise.catch(() => {
      rejected = true
    })

    await new Promise(resolve => setTimeout(resolve, 10))
    expect(rejected).toBe(false)
    releaseSibling()
    await expect(runPromise).rejects.toThrow("schedule failed")
    expect(publishDailyNote).not.toHaveBeenCalled()
  })
})

function createGatherResult(lane: string): MorningBriefingGatherResult {
  return { coverage: [], lane, report: `${lane} report` }
}

test("finishes capture intake before gathering tasks for the briefing", async () => {
  const stages: string[] = []
  await runMorningBriefingPipeline({
    publish: true,
    processInbox: async () => {
      stages.push("inbox")
    },
    prepare: async () => {
      stages.push("prepare")
    },
    lanes: [MORNING_BRIEFING_LANES[0]],
    gatherLane: async lane => {
      stages.push("gather")
      return createGatherResult(lane.key)
    },
    synthesize: async () => ({ markdown: "Briefing", newTasks: [] }),
    createTasks: async () => ({ created: [], deferred: [] }),
    finalize: async text => text,
    publishDailyNote: async () => {},
    presentInT3: async () => {},
  })
  expect(stages).toEqual(["inbox", "prepare", "gather"])
})

test("gathers and synthesizes without touching Inbox, Tasks, the daily note or T3 when not publishing", async () => {
  const processInbox = vi.fn()
  const createTasks = vi.fn()
  const publishDailyNote = vi.fn()
  const presentInT3 = vi.fn()
  const newTasks = [{ notes: "From the morning briefing", title: "Reply to Ann" }]
  const finalize = vi.fn(async (text: string) => `${text}\nfinal`)

  const markdown = await runMorningBriefingPipeline({
    publish: false,
    processInbox,
    prepare: async () => {},
    lanes: [MORNING_BRIEFING_LANES[0]],
    gatherLane: async lane => createGatherResult(lane.key),
    synthesize: async () => ({ markdown: "Briefing", newTasks }),
    createTasks,
    finalize,
    publishDailyNote,
    presentInT3,
  })

  expect(markdown).toBe("Briefing\nfinal")
  expect(finalize).toHaveBeenCalledWith("Briefing", {
    created: [],
    deferred: [],
    previewed: newTasks,
  })
  expect(processInbox).not.toHaveBeenCalled()
  expect(createTasks).not.toHaveBeenCalled()
  expect(publishDailyNote).not.toHaveBeenCalled()
  expect(presentInT3).not.toHaveBeenCalled()
})
