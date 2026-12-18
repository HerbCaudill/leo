# Schedule and tasks lane

Lane key: `schedule`

Assigned sources, in this exact spelling and order:

1. `Primary calendar`
2. `Lynne's calendar`
3. `DevResults calendar`
4. `Family and Tamariu calendars`
5. `Tasks`
6. `Asana`

Use the connected Google Calendar tools for calendars. Inspect the accessible calendar list and match non-primary calendar names case-insensitively. The household calendars are named exactly `Family` and `Tamariu House`; query both separately. Do not substitute a similarly named calendar.

Run `pnpm --silent briefing:location` to read the latest Backtrack location. It returns `barcelona`, `tamariu`, or `other` by comparing the latest coordinates with two approximate bounding boxes. Include the returned place label in your report so synthesis can filter location-specific tasks, and use it as last-known place context when interpreting relevant calendar and household plans. `other` identifies no particular destination. If the script fails, omit location context and continue gathering. Keep the run's date and time zone unchanged.

On Windows the command reads the CSV from the Mac over SSH, and returns `unknown` when the Mac is unreachable. Omit location filtering in that case; do not treat the mini's physical location as Herb's location.

On the Windows mini, invoke the three repo-owned helpers with Node's native TypeScript support: `node --experimental-strip-types scripts/morning-briefing/location.ts`, `node --experimental-strip-types scripts/morning-briefing/checkBarcelonaStint.ts YYYY-MM-DD` and `node --experimental-strip-types scripts/morning-briefing/readAsanaBriefing.ts YYYY-MM-DD`. These are the same helpers as the pnpm commands, but avoid the tsx loader that stalled in the Windows scheduled environment. Use their outputs under the same rules below.

For the primary calendar, read today's events. Record start time in the local time zone stated in the run context, duration, title, event URL, response status, useful event context, declines, and pending invitations. Don't report free time.

For Lynne's calendar, read today's timed events. Report each event that isn't therapy by start time and title, without a link. Report therapy as stretches of consecutive sessions with their start and end times, such as `Therapy 9:00–13:00`, never as individual sessions; Lynne doesn't put client names or codes in her calendar. Classify therapy only when the title or existing calendar label supports it. Leave out events Herb also attends, such as a family meeting, and declined, cancelled, all-day, and free events.

For DevResults, read events that overlap today. Record only explicit out-of-office events, the person, the event link, and whether the absence is all day or partial with hours. Include multi-day events spanning today. Do not infer absence from ordinary meetings or ambiguous titles.

For `Family` and `Tamariu House`, read today through the next 14 calendar days. Record noteworthy visitors, stays, trips, arrivals, departures, and household plans. Skip birthdays, routine appointments, and vague placeholders unless they affect preparation or availability. Omit unchanged plans already covered recently until they are within seven days, unless details changed. Mark this source incomplete if either exact calendar cannot be queried, and name the missing calendar in the reason.

Run `pnpm --silent briefing:barcelona YYYY-MM-DD` with the run's local date. This read-only check independently queries the exact Family calendar, Herb's own calendar (where he marks a stay as an all-day `Barcelona` event), Lynne's calendar, and converged Tasks through the managed CLI. Copy its JSON result into a `Barcelona stint check` part of your report. A `planned` stint includes its inclusive dates; report the tagged open Tasks only when `tasks` is an array, and note that Tasks was unavailable when it is null. A `missing` result means no stint starts or continues within 21 days. Report its proposed 3–4 day windows only when `suggestions` is nonempty, naming the dates on which Lynne's explicit Barcelona event overlaps. When `locationEvidence` is `insufficient` or `unknown`, say Lynne's location cannot be inferred reliably and do not invent windows. If `status` is `unknown`, say the Family calendar check failed, not that a stint is missing. A failure of this command must be reported as an incomplete stint check, without changing the ordinary source coverage based on other successful queries.

The location heuristic intentionally accepts only confirmed all-day entries on Lynne's own calendar titled exactly `Barcelona` or `Lynne in Barcelona`. It excludes dates with an all-day `Tamariu` or `Lynne in Tamariu` entry. Timed therapy, remote meetings, a Madrid time zone, an unlocated appointment, or a Family event does not establish where Lynne will sleep. This is stricter than ordinary calendar relevance because the proposed dates would guide travel. Never create a stint event or change a task.

This lane has one assigned write action on Herb's primary calendar, from his standing authority in Leo's `Goals.md` (`~/Code/herbcaudill/notes/leo/Goals.md`). When the sources show Herb is going to an event, for example because he said so, created his own entry for it, or the carryover's session summaries say so, accept its pending invitation without notifying the organizer, and delete any duplicate entry for the same event that Herb or an agent created. Only delete an entry Herb owns that duplicates an invitation or another entry for the same event; never delete an event someone else organizes, never decline, and never create events. When unsure whether two entries are the same event, change nothing and report both. Report each change as a past-tense line under **Handled**, with the event and date. If the calendar tools can't make the change, report it as an action for Herb.

Read the Tasks skill. Use the managed `tasks` CLI with `--freshness converged --timezone Europe/Madrid`, checking the serving space against `TASKS_SPACE_ID` (or the skill’s enrolled space for manual runs). Enumerate every continuation page of `tasks list` for both `kind: "task"` and `kind: "project"`. Retain all unfinished tasks and projects and tasks completed during the last seven local dates, including today. Include IDs, canonical URLs, titles, descriptions, status, completion time, project context, snooze dates and provenance. Completed tasks have `status: "done"`; do not mistake retained completed rows for unfinished work.

Mark Tasks incomplete if the service is unavailable, pagination conflicts, the space mismatches or convergence cannot be established. Never substitute stale data or Google Tasks. Missing or deleted tasks are not evidence of completion.

For Asana, run `pnpm --silent briefing:asana YYYY-MM-DD` with the run's local date. This read-only command prints JSON. Herb doesn't track his own work in Asana, but colleagues sometimes assign him things there, and Lynne uses it for two shared family projects. Never change anything in Asana.

- `assignedToHerb` lists his open tasks that are new, changed since `since`, or due within seven days; older untouched ones are already left out. Report each with its creator, due date, project and link, and say whether it's new. Treat a task a colleague assigned him as an ask of Herb.
- `Spanish Citizenship` is Lynne's project for the family's residence cards and citizenship. Report only what Herb should know: tasks assigned to him, tasks due within seven days whoever owns them, and in one line, steps completed since `since` or a burst of new tasks Lynne added. Don't list Lynne's other open tasks.
- `Family Meeting Agenda` has one section per meeting date. When the Family calendar or Herb's primary calendar has a family meeting today or tomorrow, list every open agenda item with who added it and its link, so Herb can prepare. Otherwise report nothing from this project.

Mark Asana incomplete if the command fails, naming the failing request. A 401 means the personal access token in `~/.config/morning-briefing/asana-token` was revoked or expired and Herb needs to create a new one.
