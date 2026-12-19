import type { LogEntry, Platform } from "./types.ts"

/*
 * Read the decisions a bookmark review log records. A log is a series of `##` review sections. A
 * section lists its queue as numbered lines holding each post's ID in backticks, then gives each
 * reviewed item a `### N. Title` entry; a one-item section can put its entry's paragraphs directly
 * in the section. X numbers restart in every section, while Bluesky numbers run across the log,
 * so an entry number resolves against its own section's queue first and then the whole log.
 *
 * Decisions are dated paragraphs: `Decision, YYYY-MM-DD:` and `Discussion outcome, YYYY-MM-DD:`,
 * or, in older entries, one `YYYY-MM-DD.` paragraph holding both research and a decision or a
 * verified removal.
 * Deferrals are `Deferred, YYYY-MM-DD:` paragraphs or a "decision pending" note. Research,
 * queue listings and review summaries are not decisions.
 */
export function parseReviewLog(
  /** The log's Markdown. */
  markdown: string,
  /** Platform, which decides the ID format. */
  platform: Platform,
): { entries: LogEntry[]; warnings: string[] } {
  const queueLine = QUEUE_LINES[platform]
  const logQueue = new Map<number, string>()
  const entries: LogEntry[] = []
  const warnings: string[] = []
  let section = ""
  let sectionQueue = new Map<number, string>()
  let sectionHasEntries = false
  let draft: Draft | undefined

  const flush = () => {
    if (!draft) return
    const state = readState(draft.paragraphs)
    for (const number of draft.numbers) {
      const id = sectionQueue.get(number) ?? logQueue.get(number)
      if (!id)
        warnings.push(`Entry "${draft.entry}" in "${section}" has no queued ID for item ${number}`)
      else if (state) entries.push({ id, entry: draft.entry, section, ...state })
    }
    draft = undefined
  }

  for (const line of markdown.split(/\r?\n/)) {
    const sectionHeading = /^## (.+)$/.exec(line)
    if (sectionHeading) {
      flush()
      section = sectionHeading[1].trim()
      sectionQueue = new Map()
      sectionHasEntries = false
      continue
    }
    if (line.startsWith("### ")) {
      flush()
      const heading = ENTRY_HEADING.exec(line)
      if (!heading) continue
      sectionHasEntries = true
      draft = {
        entry: line.slice(4).trim(),
        numbers: heading[1].split(/,\s*|\s+and\s+/).map(Number),
        paragraphs: [],
      }
      continue
    }
    const queued = queueLine.exec(line)
    if (queued) {
      sectionQueue.set(Number(queued[1]), queued[2])
      logQueue.set(Number(queued[1]), queued[2])
      continue
    }
    // Indented lines are notes nested in a queue item, and other block types hold no decisions.
    if (!line.trim() || /^[\s>|#-]/.test(line)) continue
    if (!draft && !sectionHasEntries && sectionQueue.size === 1) {
      const [[number, id]] = sectionQueue
      draft = { entry: `${number}. ${id}`, numbers: [number], paragraphs: [] }
    }
    draft?.paragraphs.push(line)
  }
  flush()
  return { entries, warnings }
}

/** Fold an entry's paragraphs, in order, into its latest recorded state. */
function readState(
  /** The entry's paragraphs. */
  paragraphs: string[],
): Omit<LogEntry, "id" | "entry" | "section"> | undefined {
  let status: LogEntry["status"] | undefined
  let kept = false
  let removalPending = false
  let capturePending = false
  for (const paragraph of paragraphs) {
    const paragraphStatus = readStatus(paragraph)
    if (paragraphStatus) {
      status = paragraphStatus
      kept = paragraphStatus === "decided" && KEPT.test(paragraph)
    }
    removalPending = latest(paragraph, REMOVAL_PENDING, REMOVED) ?? removalPending
    capturePending = latest(paragraph, CAPTURE_PENDING, CAPTURED) ?? capturePending
  }
  return status && { status, kept, removalPending, capturePending }
}

/** Classify one paragraph as a decision, a deferral, or neither. */
function readStatus(
  /** One paragraph of an entry. */
  paragraph: string,
): LogEntry["status"] | undefined {
  if (DEFERRED.some(pattern => pattern.test(paragraph))) return "deferred"
  if (DECISION.test(paragraph)) return "decided"
  // A verified removal follows only a decision, even when the entry doesn't name the choice.
  if (
    LEGACY_ENTRY.test(paragraph) &&
    (LEGACY_DECISION.test(paragraph) || lastIndex(paragraph, REMOVED) >= 0)
  )
    return "decided"
}

/** Whether the later of a "pending" and a "done" mention in the paragraph is the pending one. */
function latest(
  /** One paragraph of an entry. */
  paragraph: string,
  /** Marks the action as pending. */
  pending: RegExp,
  /** Marks the action as done. */
  done: RegExp,
): boolean | undefined {
  const pendingAt = lastIndex(paragraph, pending)
  const doneAt = lastIndex(paragraph, done)
  if (pendingAt < 0 && doneAt < 0) return undefined
  return pendingAt > doneAt
}

/** Position of the pattern's last match, or -1. */
function lastIndex(
  /** Text to search. */
  text: string,
  /** Pattern to find; must have the global flag. */
  pattern: RegExp,
): number {
  return Math.max(-1, ...[...text.matchAll(pattern)].map(match => match.index))
}

// CONSTANTS

/** Numbered queue lines whose first backticked value is the post's ID. */
const QUEUE_LINES: Record<Platform, RegExp> = {
  x: /^(\d+)\.\s[^`]*`(\d{10,})`/,
  bluesky: /^(\d+)\.\s[^`]*`(at:\/\/[^`\s]+)`/,
}
/** An item entry, which can cover several queue numbers, as in `### 1 and 20.`. */
const ENTRY_HEADING = /^### (\d+(?:(?:,\s*|\s+and\s+)\d+)*)\.\s/
/** A dated decision, or a discussion outcome that follows one. */
const DECISION = /^(?:Decision|Discussion outcome), \d{4}-\d{2}-\d{2}:/
/** An explicit deferral. */
const DEFERRED = [
  /^Deferred, \d{4}-\d{2}-\d{2}:/,
  /\bdecision (?:is |remains |still )?(?:pending|deferred)\b/i,
  /\bHerb deferred\b/,
]
/** Older entries put research and decision in one paragraph that starts with its date. */
const LEGACY_ENTRY = /^\d{4}-\d{2}-\d{2}\.\s/
/** What makes an older dated paragraph a decision rather than research alone. */
const LEGACY_DECISION = /\b(?:chose|decided|asked for|asked to|asked an?)\b|\bHerb: /
/** A decision to keep the bookmark. */
const KEPT = /\bchose Keep\b|\bkeep(?:s|ing)? (?:the|this) bookmark\b|\bbookmark (?:is )?kept\b/i
/** An approved removal not yet verified. */
const REMOVAL_PENDING = /\bremoval (?:is |remains |still )?pending\b|\bpending removal\b/gi
/** A verified removal, by this review or earlier. */
const REMOVED =
  /\bunbookmarked\b|\bremoved and verified absent\b|\bverified (?:each |it )?absent\b|\bconfirmed (?:it|the bookmark(?: is)?) absent\b|\balready removed\b/gi
/** An agreed capture not yet verified. */
const CAPTURE_PENDING = /\bcapture (?:is |remains |still )?pending\b|\bpending capture\b/gi
/** A verified capture. */
const CAPTURED = /\bcapture (?:is |was )?(?:verified|done|completed?)\b/gi

// TYPES

/** An entry whose paragraphs are still being collected. */
type Draft = {
  /** Heading without its `###`. */
  entry: string
  /** Queue numbers the entry covers. */
  numbers: number[]
  /** Paragraphs so far. */
  paragraphs: string[]
}
