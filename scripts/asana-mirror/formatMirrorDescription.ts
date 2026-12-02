import type { AsanaMirrorTask } from "./types.ts"

/** Format the initial Tasks description for a newly mirrored Asana task. */
export function formatMirrorDescription(
  /** Asana task being mirrored. */
  task: AsanaMirrorTask,
): string {
  const metadata = [`Asana: ${task.permalinkUrl}`]
  if (task.projects.length > 0) metadata.push(`Project: ${task.projects.join(", ")}`)
  else if (task.parentName) metadata.push(`Subtask of: ${task.parentName}`)
  if (task.dueOn) metadata.push(`Due: ${task.dueOn}`)
  if (task.startOn) metadata.push(`Start: ${task.startOn}`)

  const notes = task.notes.trim()
  return notes ? `${metadata.join("\n")}\n\n${notes}` : metadata.join("\n")
}
