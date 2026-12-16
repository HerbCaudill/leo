# Leo

Leo is my AI chief of staff. Every morning we go through my calendar, what I owe people, what they owe me, and anything that’s come up since yesterday. During the day Leo keeps an eye on work I’ve set in motion and comes back to me when there’s a decision to make.

The tricky part is remembering what happened _after_ a briefing. If Leo reminds me that I owe someone a reply and I say “I took care of that on the phone,” I want that to be the last time we discuss it. Tomorrow morning the email will still look unanswered.

This repository contains the scheduled jobs and agent instructions that tie those conversations together. Leo runs on two computers and uses a handful of tools I already spend my day in.

## Where everything lives

I talk to Leo in **[T3 Code](https://t3.codes/)**. The sidebar is my inbox. Conversations where an agent is busy go into Working. When I’ve dealt with something, I settle the thread. What’s left is what needs my attention.

**Tasks** is where I keep track of work. I have an inbox for things I haven’t sorted out, active tasks and projects, and things I’ve put off until a specific date. That date can be weeks before the work is due. Leo reads and updates the board through the [Tasks integration](docs/tasks-integration.md).

**Obsidian** is where Leo keeps the context that would be hard to reconstruct from a task list. The private notes are ordinary Markdown files I can read and edit.

| Note                    | What Leo uses it for                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `leo/Goals.md`          | My priorities and the limits of what Leo can do on my behalf                          |
| `leo/Follow-ups.md`     | Commitments in both directions, the original source and when Leo last raised each one |
| `leo/Watching.md`       | Work to check in the background and how to tell whether it’s making progress          |
| `leo/log/YYYY-MM-DD.md` | What Leo investigated or did that day                                                 |
| `daily/YYYY-MM-DD.md`   | The briefing we started the day with                                                  |

My [standing instructions](AGENTS.md) tell Leo how to use those notes. When I change my mind, Leo updates the old entry so the next agent doesn’t have to decide which version to believe. The instructions also spell out who gets to do what. Leo can prepare a Gmail draft for me to review. Sending it takes an explicit request from me.

## How work comes in

An always-on [Windows mini PC](docs/windows-briefing.md) runs most of the jobs. My MacBook handles sources that depend on the laptop. Obsidian Sync carries notes between them. The mini can put together a briefing while the Mac is asleep, but it has to say when it’s working from old information.

- **Reminders.** I can ask Siri to remind me of something. Every hour the [Mac job](scripts/mac-sources/run.ts) moves undated items from my Reminders list into the Tasks inbox. It checks that the new task exists before marking the reminder done. Dated reminders stay put so my phone can alert me.
- **Asana.** The mini schedules the [Asana mirror](docs/asana-mirror.md) every 15 minutes. It copies assignments into Tasks and syncs completion and reopening in both directions. I can rewrite a task in my own words without changing what a colleague wrote in Asana.
- **Messages and meetings.** The Mac sends recent Apple Messages and WhatsApp conversations directly to the mini. Exports more than two hours old are marked stale. Separate jobs bring Zoom transcripts into the vault and [archive coding sessions](https://github.com/HerbCaudill/dotfiles/blob/main/docs/agent-transcripts.md) from both machines. Leo can go back to what we actually said.
- **Bookmarks.** The mini archives [X](docs/x-bookmarks.md) and [Bluesky](docs/bluesky-bookmarks.md) bookmarks hourly. Saving a post doesn’t put it on my to-do list. I decide what to do with it during the morning review.

The [inbox processor](docs/inbox.md) can also hand research to a separate worker. It saves the findings in Obsidian and links them from the task. The next briefing can proceed while the research is still running.

## How the morning briefing works

Each morning the mini starts [two independent jobs](scripts/morning-briefing/runScheduledBriefings.ts). One catches me up on my own life. The other catches me up on the news. Each gets its own pinned T3 conversation, and either can finish if the other fails.

### The personal briefing

The [morning job](scripts/morning-briefing/runMorningBriefingPipeline.ts) refreshes the inbox, then looks back at the open issues in the last three briefings. It also [reviews the conversations](scripts/morning-briefing/prompts/session-review.prompt.md) that followed those briefings. It pulls out decisions, corrections, things I’ve resolved and anything I asked Leo to do that’s still unconfirmed. That’s how “I took care of that on the phone” makes it into the next morning’s run.

Five Codex agents then work in parallel. Each gets the recent context and a specific set of questions.

| Agent                                                                       | What it checks                                                                          |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [Schedule](scripts/morning-briefing/prompts/schedule.prompt.md)             | Calendars, Tasks and upcoming Asana commitments                                         |
| [Communications](scripts/morning-briefing/prompts/communications.prompt.md) | Email, Slack and messages that need a reply or change what I know                       |
| [Work](scripts/morning-briefing/prompts/work.prompt.md)                     | GitHub activity, meeting transcripts and recent work with agents                        |
| [Documents](scripts/morning-briefing/prompts/documents.prompt.md)           | New scans to file in Google Drive and anything in them that needs action                |
| [Leo](scripts/morning-briefing/prompts/leo.prompt.md)                       | Outstanding promises, personal reminders and progress on priorities in my private notes |

Each agent returns a structured report. The job checks the reports and retries a failed one. If it still fails, the briefing flags the gap. I need to know the difference between “nothing in Slack needs you” and “I couldn’t read Slack.”

A [writer](scripts/morning-briefing/prompts/synthesis.prompt.md) sees all five reports together. It connects related items, decides what merits my attention and proposes new tasks. The job [checks for duplicates and creates the tasks](scripts/morning-briefing/createInboxTasks.ts), then adds links to the ones it actually created. If the board is unavailable, the briefing lists what didn’t get saved.

Leo writes the finished briefing to my daily note. The [T3 conversation](scripts/morning-briefing/prompts/morning-presentation.prompt.md) opens with that exact text.

### The conversation afterward

On weekdays, I edit and post the draft standup Leo prepared. On Fridays we also put together my weekly update. I tend to put off phone calls, so I’ve asked Leo to pick one, check opening hours and pull together the number and details I’ll need. After the call I tell Leo what happened.

We sort through files on my desktop and photos of paperwork, then [review the whole active task list](https://github.com/HerbCaudill/dotfiles/blob/main/home/.claude/skills/task-review/SKILL.md) one item at a time. If something keeps getting put off, we try to find out why. A task to request a repair sat on my list for months. Buried in the notes was the fact that I needed to take a video of the problem first. Taking the video became the task.

Once we’re done, Leo opens a separate bookmark review if there’s anything left to decide. The [morning briefing notes](docs/morning-briefing.md) cover the full sequence.

### The news briefing

The [news job](docs/news-briefing.md) collects headlines and URLs from news sites. An agent picks stories, the job fetches those articles, and a second pass writes the summaries with links to the sources. The job commits the candidates, selected articles and finished news digest to [briefings/](briefings/) before triggering the news thread.

The news archive is public. My personal briefings, notes and conversation history live outside this repository.

## What happens between briefings

Every half hour the [heartbeat](docs/heartbeat.md) on the mini reads `Watching.md`. For each item I want to know what result has changed. An agent can be busy for hours while the number of passing tests stays flat. A [quick check](scripts/heartbeat/triage.prompt.md) flags potential problems for a second agent to investigate. The investigator can restart stalled work I’ve already approved. It records the outcome in the journal, which the morning briefing reads.

Routine checks run outside T3. If an investigation needs a decision from me, Leo puts the question in the thread where the work is happening, or starts one if there isn’t one. That gives me the history of the problem right where I need it.

The heartbeat also handles two specialized jobs. A third runs independently on the Mac.

- **[Agent mailbox](docs/agent-mailbox.md).** Leo and my wife’s assistant exchange Markdown files in a shared Google Drive folder. The morning job reports newly filed household scans. Incoming messages go straight to the heartbeat’s investigator. A message can supply information, but it can’t grant Leo new permissions.
- **[Parity sweep](docs/parity-sweep.md).** The mini continuously compares the behavior of two versions of DevResults. The sweep records test results. At the start of each heartbeat, a [dispatcher](scripts/parity-sweep/dispatch.ts) assigns failures to fresh agents as capacity opens up. Subsequent sweeps measure whether their fixes worked.
- **[CI watcher](docs/ci-watch.md).** Every two minutes the Mac checks whether the main branch of DevResults Next has started failing its automated checks. A script uses the failure log and commit history to find the likely responsible T3 thread and wake it. The check itself needs no model.

## Following a run

The [Windows runner](scripts/windows/runBriefingJob.ps1) shows which TypeScript programs the scheduled tasks invoke. The [morning entry point](scripts/morning-briefing/run.ts) and [heartbeat](scripts/heartbeat/run.ts) coordinate the work. The [prompts](scripts/morning-briefing/prompts/) describe the decisions I’ve left to agents. My [dotfiles](https://github.com/HerbCaudill/dotfiles) supply shared skills, [model selection](https://github.com/HerbCaudill/dotfiles/blob/main/docs/llm.md) and the Mac’s job schedules.

Each personal briefing run leaves a private directory under `~/.local/state/morning-briefing/` with a manifest, the source reports, the merged input and the final text. If something important is missing, those files tell me whether Leo could see it, whether the writer left it out, or whether the briefing failed to reach me.

`pnpm briefing:morning --dry-run` prints the planned sources and destinations without contacting them. A live run can change calendars, file documents, create tasks and publish news. Even `--no-publish` lets the agents gathering information carry out their standing instructions.
