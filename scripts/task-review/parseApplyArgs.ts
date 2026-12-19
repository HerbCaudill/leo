import type { ReviewAction } from "./types.ts"

/** Parse `<taskId> <action> [args]… --note "<text>"` into one checked review decision. */
export function parseApplyArgs(
  /** Command-line arguments after the script name. */
  argv: string[],
) {
  const [taskId, ...rest] = argv
  if (!taskId || taskId.startsWith("-")) throw new Error(USAGE)
  const actions: ReviewAction[] = []
  let note: string | undefined
  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]!
    if (token === "--note") note = rest[++i]
    else if (token === "complete" || token === "delete" || token === "to-tasks" || token === "star")
      actions.push({ type: token })
    else if (token === "snooze") {
      const date = rest[++i] ?? ""
      if (!isCalendarDate(date)) throw new Error(`snooze needs a YYYY-MM-DD date, not "${date}"`)
      actions.push({ type: "snooze", date })
    } else if (token === "retitle") {
      const title = rest[++i]?.trim()
      if (!title) throw new Error("retitle needs a nonblank title")
      actions.push({ type: "retitle", title })
    } else throw new Error(`Unknown action "${token}"\n${USAGE}`)
  }
  if (!note?.trim()) throw new Error(`Every review needs --note "<what was decided>"\n${USAGE}`)
  checkCombination(actions)
  return { taskId, actions, note: note.trim() }
}

/** Refuse duplicates and decisions that undo each other. */
function checkCombination(
  /** Parsed actions. */
  actions: ReviewAction[],
) {
  const types = actions.map(action => action.type)
  if (new Set(types).size !== types.length) throw new Error("Each action can appear only once")
  const terminal = types.filter(type => ["complete", "delete", "snooze"].includes(type))
  if (terminal.length > 1) throw new Error(`Choose one of ${terminal.join(", ")}`)
  if (types.includes("delete") && types.length > 1)
    throw new Error("delete can't be combined with other actions")
  // Completing or snoozing a task takes it out of Next steps and Tasks, undoing star and to-tasks.
  if (terminal.length && (types.includes("star") || types.includes("to-tasks")))
    throw new Error(`${terminal[0]} can't be combined with star or to-tasks`)
}

/** Whether a string is a real Gregorian date in YYYY-MM-DD form. */
function isCalendarDate(
  /** Candidate date. */
  value: string,
) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  )
}

// CONSTANTS

const USAGE =
  'Usage: pnpm review:apply <taskId> [complete | delete | snooze YYYY-MM-DD | to-tasks | retitle "<title>" | star]… --note "<text>"'
