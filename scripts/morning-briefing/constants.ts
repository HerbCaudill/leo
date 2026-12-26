import { homedir } from "node:os"
import { join, resolve } from "node:path"

/** Absolute path to this repository. */
export const BRIEFINGS_REPOSITORY_PATH = resolve(import.meta.dirname, "../..")

/** Absolute path to the Codex executable used by scheduled runs. */
export const CODEX_COMMAND_PATH =
  process.env.CODEX_COMMAND_PATH ??
  (process.platform === "win32"
    ? join(homedir(), "AppData/Local/mise/shims/codex.exe")
    : join(homedir(), "Library/pnpm/bin/codex"))

/** Directory containing Herb's Obsidian daily notes. */
export const DAILY_NOTES_DIRECTORY_PATH = join(homedir(), "Code/herbcaudill/notes/daily")

/** Herb-maintained standing guidance applied to every morning briefing run. */
export const MORNING_BRIEFING_CONTEXT_PATH = join(
  homedir(),
  "Code/herbcaudill/notes/documents/Morning briefing context.md",
)

/** Private state directory for persisted morning briefing artifacts. */
export const MORNING_BRIEFING_STATE_DIRECTORY_PATH = join(
  homedir(),
  ".local/state/morning-briefing",
)

/** Messaging stores only the Mac can read, and the file each one's export uses in `mac-sources/`. */
export const MAC_EXPORT_FILES = {
  "Apple Messages": "apple-messages.json",
  WhatsApp: "whatsapp-messages.json",
} as const

/** Separate state directory for `--no-publish` previews, so they never mix with scheduled runs. */
export const MORNING_BRIEFING_PREVIEW_STATE_DIRECTORY_PATH = join(
  homedir(),
  ".local/state/morning-briefing-preview",
)

/** Asana personal access token, used read-only by the schedule lane. */
export const ASANA_TOKEN_PATH = join(homedir(), ".config/morning-briefing/asana-token")

/** Days before the run date that count as recent in Asana, covering a weekend. */
export const ASANA_LOOKBACK_DAYS = 3

/** Shared family Asana projects the schedule lane reads in full, by project ID. */
export const ASANA_WATCHED_PROJECTS = [
  // Lynne tracks the residence card and citizenship work here
  { gid: "1218452422067733", name: "Spanish Citizenship" },
  // One section per meeting date
  { gid: "10749584153216", name: "Family Meeting Agenda" },
] as const

/** T3 Code desktop app that hosts the pinned briefing thread. */
export const T3_APP_NAME = "T3 Code (Nightly)"

/** Model role that owns the morning briefing thread, from presentation through the reviews. */
export const MORNING_BRIEFING_THREAD_ROLE = "writer"

/** T3 provider instance for each `llm` harness. */
export const T3_PROVIDER_INSTANCES: Record<string, string> = {
  antigravity: "antigravity",
  claude: "claudeAgent",
  codex: "codex",
}

/** Private URL of the separate news presentation webhook task. */
export const NEWS_T3_WEBHOOK_URL_PATH = join(
  homedir(),
  ".config/morning-briefing/news-t3-webhook-url",
)

/** Model role for all of Leo's headless agents. They rely on Codex features, so the role must use Codex. */
export const CODEX_AGENT_ROLE = "agent"

/** Model role for source gathering. */
export const MORNING_BRIEFING_ROLE = CODEX_AGENT_ROLE

/** Model role that writes the final briefing. It gets every input in its prompt, so any harness works. */
export const MORNING_BRIEFING_SYNTHESIS_ROLE = "writer"

/** The shared `llm` CLI in dotfiles, which reads the model roles table. */
export const LLM_CLI_PATH = join(homedir(), "Code/HerbCaudill/dotfiles/scripts/llm/cli.ts")

/** Independent source groups gathered in parallel. */
export const MORNING_BRIEFING_LANES = [
  {
    key: "schedule",
    promptFileName: "schedule.prompt.md",
    sources: [
      "Primary calendar",
      "Lynne's calendar",
      "DevResults calendar",
      "Family and Tamariu calendars",
      "Tasks",
      "Asana",
    ],
  },
  {
    key: "communications",
    promptFileName: "communications.prompt.md",
    sources: [
      "Gmail",
      "Slack",
      "WhatsApp",
      "Signal",
      "Apple Messages",
      "Facebook Messenger",
      "LinkedIn",
      "Discord",
    ],
  },
  {
    key: "work",
    promptFileName: "work.prompt.md",
    sources: ["GitHub", "Meeting transcripts", "Local agent sessions"],
  },
  {
    // Files new scans in Drive before reporting
    key: "documents",
    promptFileName: "documents.prompt.md",
    sources: ["Scanned documents"],
  },
  {
    // Follow-ups, checkups and e2e, from Leo's memory in the vault
    key: "leo",
    promptFileName: "leo.prompt.md",
    sources: ["Leo"],
  },
] as const

/** Heading of the copy-ready standup section, which weekend briefings leave out. */
export const STANDUP_HEADING = "### Proposed standup"

/** Accepted headings for the recap of recent work, which names the period it covers. */
export const RECAP_HEADINGS = ["### Yesterday", "### Friday", "### Friday & weekend"] as const

/**
 * Required section headings in the final briefing, in display order. A list means any one of
 * its headings fills that slot.
 */
export const REQUIRED_BRIEFING_HEADINGS = [
  "### Sources",
  "### Calendar",
  "### Open issues",
  RECAP_HEADINGS,
  STANDUP_HEADING,
  "### New tasks",
] as const

/** Headings written by synthesis before task creation determines the final section. */
export const SYNTHESIZED_BRIEFING_HEADINGS = REQUIRED_BRIEFING_HEADINGS.slice(0, -1)
