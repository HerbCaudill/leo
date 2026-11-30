import type {
  MorningBriefingGatherResult,
  MorningBriefingLane,
  MorningBriefingSynthesisResult,
  MorningBriefingTaskDraft,
  MorningBriefingTaskOutcome,
} from "./types.ts"

/** Gather independent source lanes, synthesize once, then publish the same briefing twice unless previewing. */
export async function runMorningBriefingPipeline(
  /** Injected stages for one morning briefing run. */
  args: RunMorningBriefingPipelineArgs,
): Promise<string> {
  if (args.publish) await args.processInbox()
  await args.prepare()
  const settledGatherResults = await Promise.allSettled(
    args.lanes.map(lane => args.gatherLane(lane)),
  )
  const gatherResults = settledGatherResults.map(result => {
    if (result.status === "rejected") throw result.reason
    return result.value
  })
  const synthesis = await args.synthesize(gatherResults)
  const tasks = args.publish
    ? await args.createTasks(synthesis.newTasks)
    : { created: [], deferred: [], previewed: synthesis.newTasks }
  const markdown = await args.finalize(synthesis.markdown, tasks)
  if (args.publish) {
    await args.publishDailyNote(markdown)
    await args.presentInT3(markdown)
  }
  return markdown
}

export type RunMorningBriefingPipelineArgs = {
  /** Transfer new captures before gathering the current task lists. */
  processInbox: () => Promise<void>
  /** Create deduplicated actions in the Tasks Inbox list. */
  createTasks: (tasks: readonly MorningBriefingTaskDraft[]) => Promise<MorningBriefingTaskOutcome>
  /** Add the task-creation outcome as the briefing's final section. */
  finalize: (markdown: string, tasks: MorningBriefingTaskOutcome) => Promise<string>
  /** Gather one independent source lane. */
  gatherLane: (lane: MorningBriefingLane) => Promise<MorningBriefingGatherResult>
  /** Source lanes to gather concurrently. */
  lanes: readonly MorningBriefingLane[]
  /** Prepare the carryover and run directory before gathering. */
  prepare: () => Promise<void>
  /** False for a preview that only writes run artifacts: no inbox intake, Tasks, daily note or T3 thread. */
  publish: boolean
  /** Ask T3 Code to present the saved briefing in a fresh pinned thread. */
  presentInT3: (markdown: string) => Promise<void>
  /** Save and verify the Daily briefing section in Obsidian. */
  publishDailyNote: (markdown: string) => Promise<void>
  /** Synthesize one canonical briefing from every gather artifact. */
  synthesize: (
    gatherResults: MorningBriefingGatherResult[],
  ) => Promise<MorningBriefingSynthesisResult>
}
