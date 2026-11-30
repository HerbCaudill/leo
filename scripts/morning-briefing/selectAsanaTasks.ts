import { addDays } from "./date.ts"
import type { AsanaBriefing, AsanaBriefingTask, AsanaProjectTasks, AsanaTask } from "./types.ts"

/**
 * Choose the Asana tasks worth showing the schedule lane. Herb doesn't track his own work in
 * Asana, so assigned tasks nobody has touched lately are abandoned rather than pending; only new,
 * changed or soon-due ones are kept. Watched projects are small, so every open task is kept.
 */
export function selectAsanaTasks(
  /** Fetched tasks and the run's local date. */
  args: SelectAsanaTasksArgs,
): AsanaBriefing {
  const { since } = args
  const dueBy = addDays(args.date, DUE_SOON_DAYS)
  const toBriefingTask = (task: AsanaTask) => trimTask(task, since)

  return {
    assignedToHerb: args.assigned
      .map(toBriefingTask)
      .filter(
        task =>
          task.changedRecently ||
          (task.dueOn !== "" && task.dueOn >= args.date && task.dueOn <= dueBy),
      ),
    projects: args.projects.map(project => ({
      completedRecently: project.tasks
        .filter(task => task.completed && toDate(task.completed_at) >= since)
        .map(toBriefingTask),
      name: project.name,
      openTasks: project.tasks.filter(task => !task.completed).map(toBriefingTask),
      url: `https://app.asana.com/0/${project.gid}/list`,
    })),
    since,
  }
}

/** Keep the fields the lane needs, as plain dates. */
function trimTask(task: AsanaTask, since: string): AsanaBriefingTask {
  const createdOn = toDate(task.created_at)
  const modifiedOn = toDate(task.modified_at)
  return {
    assignee: task.assignee?.name ?? "",
    changedRecently: createdOn >= since || modifiedOn >= since,
    completedOn: toDate(task.completed_at),
    createdBy: task.created_by?.name ?? "",
    createdOn,
    dueOn: task.due_on ?? "",
    modifiedOn,
    name: task.name.trim(),
    notes: task.notes.trim().slice(0, MAX_NOTES_LENGTH),
    projects: task.memberships.map(membership => membership.project.name).join(", "),
    section: task.memberships[0]?.section?.name ?? "",
    url: task.permalink_url,
  }
}

/** Take the date part of an ISO timestamp. */
function toDate(timestamp: string | null): string {
  return timestamp?.slice(0, 10) ?? ""
}

// CONSTANTS

/** Days ahead within which an assigned task's due date makes it worth showing. */
const DUE_SOON_DAYS = 7

/** Longest description passed to the lane. */
const MAX_NOTES_LENGTH = 500

// TYPES

type SelectAsanaTasksArgs = {
  /** Open tasks assigned to Herb. */
  assigned: readonly AsanaTask[]
  /** The run's local date as `YYYY-MM-DD`. */
  date: string
  /** Watched projects with their open and recently completed tasks. */
  projects: readonly AsanaProjectTasks[]
  /** First date of the lookback window, as `YYYY-MM-DD`. */
  since: string
}
