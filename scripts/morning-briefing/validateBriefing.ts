import {
  MORNING_BRIEFING_LANES,
  REQUIRED_BRIEFING_HEADINGS,
  STANDUP_HEADING,
  SYNTHESIZED_BRIEFING_HEADINGS,
} from "./constants.ts"
import { isWeekendDate } from "./date.ts"

/** Validate the canonical final briefing before either publication step. */
export function validateFinalBriefingMarkdown(
  /** Candidate briefing Markdown. */
  markdown: string,
  /** Briefing date as YYYY-MM-DD; weekend briefings have no proposed standup. */
  date: string,
): string {
  const normalized = validateBriefing(markdown, REQUIRED_BRIEFING_HEADINGS, date)
  const newTasksIndex = normalized.indexOf("\n### New tasks\n")
  if (/^### /m.test(normalized.slice(newTasksIndex + "\n### New tasks\n".length)))
    throw new Error("New tasks must be the final section")
  return normalized
}

/** Validate synthesis output before task creation adds the final section. */
export function validateSynthesizedBriefingMarkdown(
  /** Candidate briefing Markdown without New tasks. */
  markdown: string,
  /** Briefing date as YYYY-MM-DD; weekend briefings have no proposed standup. */
  date: string,
): string {
  return validateBriefing(markdown, SYNTHESIZED_BRIEFING_HEADINGS, date)
}

/** Validate shared briefing structure and source coverage. */
function validateBriefing(
  markdown: string,
  headings: readonly (string | readonly string[])[],
  date: string,
): string {
  if (!markdown.startsWith("## Daily briefing\n"))
    throw new Error("The final briefing must begin with `## Daily briefing`")

  const weekend = isWeekendDate(date)
  let previousIndex = -1
  for (const slot of headings) {
    if (weekend && slot === STANDUP_HEADING) continue
    const options = typeof slot === "string" ? [slot] : slot
    const label = options.join(" or ")
    const headingIndex = Math.max(...options.map(heading => markdown.indexOf(`\n${heading}\n`)))
    if (headingIndex < 0) throw new Error(`The final briefing is missing ${label}`)
    if (headingIndex <= previousIndex)
      throw new Error(`The final briefing has ${label} out of order`)
    previousIndex = headingIndex
  }

  if (markdown.match(/^## Daily briefing[ \t]*$/gm)?.length !== 1)
    throw new Error("The final briefing must contain one Daily briefing section")

  for (const source of MORNING_BRIEFING_LANES.flatMap(lane => lane.sources)) {
    const checklistPattern = new RegExp(
      `^- \\[([x ])\\] ${escapeRegExp(source)}(?: \\([^\\n]+\\))?$`,
      "gm",
    )
    const matches = markdown.match(checklistPattern) ?? []
    if (matches.length !== 1)
      throw new Error(`The final briefing must contain one coverage entry for ${source}`)
  }

  if (weekend) {
    if (markdown.includes(`\n${STANDUP_HEADING}\n`))
      throw new Error("The final briefing must have no proposed standup on weekends")
  } else if (!hasStandupBlocks(markdown))
    throw new Error(
      "The final briefing must contain the copy-ready standup blocks: yesterday, today and optional blockers",
    )

  return `${markdown.trimEnd()}\n`
}

/** Check that the proposed standup is two or three unlabeled bullet-only text blocks. */
function hasStandupBlocks(markdown: string): boolean {
  const start = markdown.indexOf(`\n${STANDUP_HEADING}\n`)
  if (start < 0) return false
  const body = markdown
    .slice(start + STANDUP_HEADING.length + 2)
    .split(/^### /m)[0]
    .trim()
  const blocks = body.split(/\n\s*\n/)
  return (
    blocks.length >= 2 &&
    blocks.length <= 3 &&
    blocks.every(block => /^```text\n(?:- [^\n]+\n)+```$/.test(block))
  )
}

/** Escape a source name for literal use in a regular expression. */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}
