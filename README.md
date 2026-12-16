# Leo

Leo is a personal assistant that prepares daily briefings, tracks commitments and monitors ongoing work. This repository contains the TypeScript jobs, agent prompts and [operating instructions](AGENTS.md) for a single deployment on a Windows mini PC and a MacBook.

## Components

| Component                                           | Role                                                                                                                                                |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| [T3 Code](https://t3.codes/)                        | Presents briefings and routes questions to the conversation where the work is taking place.                                                         |
| [Tasks](docs/tasks-integration.md)                  | Stores tasks, projects, deadlines, deferrals and completion status. Leo reads and updates the board through the `tasks` CLI.                        |
| Obsidian                                            | Stores daily notes, decisions, follow-ups and monitoring instructions. Obsidian Sync replicates the private vault between machines.                 |
| [Windows Task Scheduler](docs/windows-briefing.md)  | Starts the main jobs on the always-on mini through a [PowerShell runner](scripts/windows/runBriefingJob.ps1).                                       |
| [Dotfiles](https://github.com/HerbCaudill/dotfiles) | Provides the Mac’s launchd configuration, shared agent skills and [model selection](https://github.com/HerbCaudill/dotfiles/blob/main/docs/llm.md). |

## Schedule

| Frequency                               | Host | Job                                                                              |
| --------------------------------------- | ---- | -------------------------------------------------------------------------------- |
| Daily at 06:00 (Europe/Madrid)          | Mini | [Personal](docs/morning-briefing.md) and [news](docs/news-briefing.md) briefings |
| Hourly                                  | Mac  | [Reminders import and message export](scripts/mac-sources/run.ts)                |
| Hourly and before the personal briefing | Mini | [Inbox processing](docs/inbox.md)                                                |
| Every 15 minutes                        | Mini | [Asana mirror](docs/asana-mirror.md)                                             |
| Every 30 minutes                        | Mini | [Heartbeat](docs/heartbeat.md)                                                   |
| Every 2 minutes                         | Mac  | [CI watcher](docs/ci-watch.md)                                                   |
| Continuously after sign-in              | Mini | [Parity sweep](docs/parity-sweep.md)                                             |

## Inbox processing

The Mac imports undated Apple Reminders into the Tasks inbox. It marks each reminder complete after verifying the new task. Dated reminders stay in Reminders so the device can deliver the alert.

The Mac also exports recent Apple Messages and WhatsApp conversations to the mini. The briefing flags exports older than two hours as stale. Separate jobs import Zoom transcripts into Obsidian and [archive coding sessions](https://github.com/HerbCaudill/dotfiles/blob/main/docs/agent-transcripts.md) from both machines.

The Asana mirror copies assigned tasks and subtasks into Tasks. Completion and reopening sync in both directions. Edits to titles, descriptions and project assignments in Tasks stay local to that board.

The mini archives [X](docs/x-bookmarks.md) and [Bluesky](docs/bluesky-bookmarks.md) bookmarks for interactive review. Archiving a bookmark neither creates a task nor triggers research. A separate [research worker](scripts/inbox/researchQueue.ts) processes queued requests, saves findings in Obsidian and links them to the relevant task or project.

## Daily briefings

The [morning entry point](scripts/morning-briefing/run.ts) starts both briefings [in parallel](scripts/morning-briefing/runScheduledBriefings.ts). Each publishes to a separate pinned T3 thread. A failure in one leaves the other free to finish.

### Personal briefing

The [pipeline](scripts/morning-briefing/runMorningBriefingPipeline.ts) refreshes the inbox and reads open issues from the previous three daily briefings. It also [reviews the last three briefing conversations](scripts/morning-briefing/prompts/session-review.prompt.md) for decisions, corrections and unresolved requests. This allows a resolution recorded in conversation to take precedence over an older email or task.

Five Codex agents gather information in parallel.

| Agent                                                                       | Sources and responsibilities                                           |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| [Schedule](scripts/morning-briefing/prompts/schedule.prompt.md)             | Calendars, Tasks and upcoming Asana commitments                        |
| [Communications](scripts/morning-briefing/prompts/communications.prompt.md) | Email, Slack and other messaging services                              |
| [Work](scripts/morning-briefing/prompts/work.prompt.md)                     | GitHub activity, meeting transcripts and coding sessions               |
| [Documents](scripts/morning-briefing/prompts/documents.prompt.md)           | Filing new scans in Google Drive and identifying required actions      |
| [Leo](scripts/morning-briefing/prompts/leo.prompt.md)                       | Follow-ups, reminders and progress on priorities recorded in the vault |

The pipeline validates each report against a schema and retries failed requests once. If a source remains unavailable, the briefing identifies the coverage gap.

A [synthesis agent](scripts/morning-briefing/prompts/synthesis.prompt.md) combines the reports into a Markdown briefing and proposes new tasks. The pipeline [checks for duplicates](scripts/morning-briefing/createInboxTasks.ts), creates tasks and appends links to the verified records. It lists any tasks it could not save.

The publisher writes the final text to the Obsidian daily note and opens a [T3 thread](scripts/morning-briefing/prompts/morning-presentation.prompt.md) with the same text. The thread coordinates the weekday standup, recurring follow-ups, document review and [review of active tasks](https://github.com/HerbCaudill/dotfiles/blob/main/home/.claude/skills/task-review/SKILL.md). Pending bookmarks go to a separate review thread.

### News briefing

The news job collects headlines and URLs, selects stories, retrieves the selected articles and generates summaries with source links. It commits the candidates, selections and final digest to [briefings/](briefings/) before triggering the T3 news webhook.

The news archive is public. Personal briefings, notes and conversation history remain outside this repository.

## Background monitoring

The [heartbeat](scripts/heartbeat/run.ts) reads the monitoring criteria in `leo/Watching.md`. A [triage agent](scripts/heartbeat/triage.prompt.md) flags potential problems for investigation. The investigator can restart previously authorized work and records the outcome in the daily journal. When a decision is required, the heartbeat directs the question to the relevant T3 thread or creates one.

- The [agent mailbox](docs/agent-mailbox.md) exchanges Markdown messages with a second household assistant through Google Drive. The documents agent reports newly filed scans. Incoming messages bypass triage and go directly to investigation.
- The [parity sweep](docs/parity-sweep.md) continuously compares two versions of DevResults. At the start of each heartbeat, a [dispatcher](scripts/parity-sweep/dispatch.ts) assigns failures to repair agents. Subsequent sweeps verify the results.
- The [CI watcher](docs/ci-watch.md) runs independently on the Mac. It detects failures on the main branch of DevResults Next, uses logs and commit history to identify the likely responsible T3 thread, and resumes that thread. The check runs without a model.

## State and diagnostics

The private Obsidian vault holds the records shared across runs.

| Path                    | Contents                                     |
| ----------------------- | -------------------------------------------- |
| `leo/Goals.md`          | Priorities and authorized actions            |
| `leo/Follow-ups.md`     | Commitments, sources and dates last raised   |
| `leo/Watching.md`       | Monitored work and criteria for intervention |
| `leo/log/YYYY-MM-DD.md` | Investigations and outcomes                  |
| `daily/YYYY-MM-DD.md`   | Published personal briefing                  |

Each personal briefing run stores a manifest, source reports, merged input and final text under `~/.local/state/morning-briefing/YYYY-MM-DD/<run-id>/`.

`pnpm briefing:morning --dry-run` lists the planned sources and destinations without contacting them. **`--no-publish` still permits writes during data collection**, including calendar updates and document filing. See [running the morning briefing](docs/morning-briefing.md#running-it) for details.

## How to create your own version of this

Give this prompt to your agent:

```
Help me set up a personal AI assistant similar to [Leo](https://github.com/HerbCaudill/leo). Read the README to understand how it works, then help me design and implement a version that fits my needs.

Start by interviewing me, one question at a time, about my responsibilities, how I organize my work, what tools I use, and what tends to fall through the cracks.

Work with me to establish the basic building blocks:

- A system for tracking tasks and follow-ups.
- A place to keep notes and persistent memory.
- Standing instructions defining your responsibilities and authority.
- Access to my various inboxes and sources of information.
- A way to run recurring jobs on a schedule.

Use my existing tools wherever possible. Make specific recommendations and handle the technical setup yourself where you can.

Our first milestone is a daily morning briefing followed by an interactive task review. Once that's working, help me identify opportunities to automate other parts of my workflow.

The overall goal is to offload the work of remembering, tracking, investigating, and preparing things, so I can focus on the decisions and work that actually need me.
```
