/** One source's coverage status from a gather agent. */
export type MorningBriefingSourceCoverage = {
  /** Compact diagnostic detail, empty when the source was covered. */
  readonly detail: string
  /** Source name shown in the final checklist. */
  readonly source: string
  /** Whether the required source review completed. */
  readonly status: "covered" | "incomplete"
}

/** Schema-constrained result from one gather agent. */
export type MorningBriefingGatherResult = {
  /** Coverage record for every source assigned to this lane. */
  readonly coverage: readonly MorningBriefingSourceCoverage[]
  /** Stable lane key. */
  readonly lane: string
  /** Compact Markdown facts and source links for synthesis. */
  readonly report: string
}

/** Static definition of one parallel source lane. */
export type MorningBriefingLane = {
  /** Stable lane key. */
  key: string
  /** Standalone prompt file name. */
  promptFileName: string
  /** Exact source names assigned to the lane. */
  sources: readonly string[]
}

/** Schema-constrained result from the final synthesis agent. */
export type MorningBriefingSynthesisResult = {
  /** Briefing content before the deterministic New tasks section is added. */
  readonly markdown: string
  /** Actions that are absent from both incomplete and completed Tasks. */
  readonly newTasks: readonly MorningBriefingTaskDraft[]
}

/** A task selected by synthesis for creation in the Inbox list. */
export type MorningBriefingTaskDraft = {
  /** Source context and links that make the task actionable. */
  readonly notes: string
  /** Short action-oriented task title. */
  readonly title: string
}

/** Tasks created by one run, and drafts deferred after Tasks failed. */
export type MorningBriefingTaskOutcome = {
  /** Tasks successfully created in Inbox. */
  readonly created: readonly CreatedMorningBriefingTask[]
  /** Drafts not confirmed in Tasks; a rerun for the same date resumes them. */
  readonly deferred: readonly MorningBriefingTaskDraft[]
  /** Why task creation stopped, when it did. */
  readonly error?: string
  /** Drafts listed but not created, because the run didn't publish. */
  readonly previewed?: readonly MorningBriefingTaskDraft[]
}

/** A task successfully created in Tasks. */
export type CreatedMorningBriefingTask = MorningBriefingTaskDraft & {
  /** Browser URL for the created task. */
  readonly url: string
}

/** A messaging service the briefing reads from local databases. */
export type LocalMessagesSourceName = "Signal" | "Apple Messages" | "WhatsApp"

/** Recent messages read headlessly from one local messaging app. */
export type LocalMessagesSource = {
  /** Source name matching the briefing checklist. */
  readonly source: LocalMessagesSourceName
  /** Whether the local data could be read. */
  readonly status: "complete" | "stale" | "unavailable"
  /** Last Mac export time, when this source comes from the retained Mac artifact. */
  readonly exportedAt?: string
  /** Why the source could not be read. */
  readonly reason?: string
  /** Recent conversations, oldest message first. */
  readonly conversations: readonly LocalConversation[]
}

/** One conversation as a compact transcript. */
export type LocalConversation = {
  /** Contact or group name, or the raw identifier when no name is known. */
  readonly name: string
  /** Whether Herb archived the chat; WhatsApp uses archiving for permanently muted groups. */
  readonly archived?: boolean
  /** One `YYYY-MM-DD HH:MM Sender: text` line per message. */
  readonly transcript: string
}

/** An Asana task with the fields the briefing requests. */
export type AsanaTask = {
  /** Assigned person, or null when unassigned. */
  readonly assignee: { readonly name: string } | null
  /** Whether the task is done. */
  readonly completed: boolean
  /** Completion time as an ISO timestamp. */
  readonly completed_at: string | null
  /** Creation time as an ISO timestamp. */
  readonly created_at: string
  /** Person who created the task. */
  readonly created_by: { readonly name: string } | null
  /** Due date as `YYYY-MM-DD`. */
  readonly due_on: string | null
  /** Projects and sections the task belongs to. */
  readonly memberships: readonly {
    /** Project name. */
    readonly project: { readonly name: string }
    /** Section name within the project. */
    readonly section: { readonly name: string } | null
  }[]
  /** Last change time as an ISO timestamp, including comments. */
  readonly modified_at: string
  /** Task title. */
  readonly name: string
  /** Plain-text description. */
  readonly notes: string
  /** Link that opens the task in Asana. */
  readonly permalink_url: string
}

/** The tasks fetched from one watched Asana project. */
export type AsanaProjectTasks = {
  /** Asana project ID. */
  readonly gid: string
  /** Project name. */
  readonly name: string
  /** Open tasks and tasks completed during the lookback window. */
  readonly tasks: readonly AsanaTask[]
}

/** One Asana task, trimmed for the schedule lane. */
export type AsanaBriefingTask = {
  /** Task title. */
  readonly name: string
  /** Link that opens the task in Asana. */
  readonly url: string
  /** Assigned person's name, or an empty string. */
  readonly assignee: string
  /** Creator's name, or an empty string. */
  readonly createdBy: string
  /** Creation date as `YYYY-MM-DD`. */
  readonly createdOn: string
  /** Date of the last change, including comments, as `YYYY-MM-DD`. */
  readonly modifiedOn: string
  /** Due date as `YYYY-MM-DD`, or an empty string. */
  readonly dueOn: string
  /** Completion date as `YYYY-MM-DD`, or an empty string. */
  readonly completedOn: string
  /** Project names joined with commas. */
  readonly projects: string
  /** First section name, such as a family meeting date, or an empty string. */
  readonly section: string
  /** Whether the task was created or changed during the lookback window. */
  readonly changedRecently: boolean
  /** Description, shortened. */
  readonly notes: string
}

/** What the schedule lane reads from Asana. */
export type AsanaBriefing = {
  /** First date of the lookback window, as `YYYY-MM-DD`. */
  readonly since: string
  /** Open tasks assigned to Herb that are new, changed or due soon. */
  readonly assignedToHerb: readonly AsanaBriefingTask[]
  /** Watched projects with all their open tasks. */
  readonly projects: readonly {
    /** Project name. */
    readonly name: string
    /** Link that opens the project in Asana. */
    readonly url: string
    /** Every open task. */
    readonly openTasks: readonly AsanaBriefingTask[]
    /** Tasks completed during the lookback window. */
    readonly completedRecently: readonly AsanaBriefingTask[]
  }[]
}
