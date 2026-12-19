# Task review commands

The morning task review reads and changes Herb's Tasks board through two commands in `scripts/task-review/`, built on [the Tasks client](tasks-integration.md). They replace hand-written `tasks` CLI calls, so the reviewing agent doesn't have to know input shapes, pagination or request-ID rules. Run them from `C:\Code\HerbCaudill\leo` on the mini, where the Tasks peer runs.

## `pnpm -s review:load [views…]`

Reads each named view (default `inbox next-steps other active`) with converged freshness, follows every continuation page and restarts a view whose result set changes mid-read. It drops completed tasks and `waiting` tasks (later steps of a sequential project), and keeps each task once, in the first view it appears in. It prints `{ today, views, tasks }`, where each task has:

- `id`, `title`, `view`, `status`, `project`, `projectId`, `tag` (effective context), `starred`, `bin`, `hiddenUntil` and `link` (`https://tasks.herbcaudill.com/?task=<id>`).
- `createdOn` and `ageDays`, from the ULID, in Europe/Madrid calendar days. `migrated` is true for tasks created on September 29–30, 2026, which came from the Google Tasks migration and are older than their ID shows.
- `lastReview`: the last `Reviewed YYYY-MM-DD: <note>` line in the description, as `{ date, note }`.
- `stale` and `staleReasons`: older than two weeks, migrated, or still open after a review on an earlier day.
- `description`, in full, so callers don't need another read.

A full load takes one to three minutes. Each converged read waits for its own freshness check, and the peer serializes requests, so reading views concurrently only runs into the transport deadline.

## `pnpm -s review:apply <taskId> <action>… --note "<text>"`

Actions, which can be combined in one call:

- `complete`: completes the task, or the current occurrence of a repeating task.
- `delete`
- `snooze YYYY-MM-DD`: hides the task until that date; it comes back to the Inbox.
- `to-tasks`: moves the task to the `other` view, which Herb calls Tasks.
- `retitle "<title>"`
- `star`: puts the task in Next steps, which also takes it out of the Inbox.

`--note` is required. Only one of `complete`, `delete` and `snooze` is allowed, `delete` stands alone, and `complete` or `snooze` can't be combined with `star` or `to-tasks`, since they would undo them.

The command reads the task fresh, then runs the actions in a fixed order (retitle, to-tasks, star, then snooze or complete) and appends `Reviewed <today>: <note>` to the description with the full observed base. A deleted task gets its note first. Every action carries `expected` preconditions built from a fresh read: `title`, `status`, `projectId`, `tagId` and `hiddenUntil`. It stops at the first write that isn't saved and doesn't write the note.

It prints `{ taskId, link, today, steps, state, verified, problems }`. `steps` gives each write's request ID and outcome: `saved`, `conflict`, `invalid`, `unavailable` or `unconfirmed` (with the `inspect` evidence). `state` is a fresh read-back, and `problems` lists every unsaved step and every saved change the read-back doesn't show. The exit code is 0 only when everything is verified, 1 when something needs attention and 2 for bad arguments or an unreachable board.

### Retries

Each step's request ID is `task-review:<taskId>:<step>:<today>`, where a retitle, snooze or note step includes its title, date or a digest of its text. The original input is journaled under `~/.local/state/tasks-client/review/` before it's sent, so running the same command again on the same day:

- skips steps already confirmed;
- resends a pending (`unconfirmed` or `unavailable`) step with its original ID and input, so the peer replays it rather than applying it twice;
- starts a new attempt, with a `:2`, `:3`… suffix and fresh preconditions, only after a definite `conflict` or `invalid`, which the peer guarantees wrote nothing.

## CLI shapes behind it

These were confirmed against the selected release's own executor (`e96a591`), using its in-memory test fixture, on December 19, 2026:

- `set-star` takes `{ "taskId": "<id>", "starred": true | false }`. Starring an Inbox task also moves it to `open`.
- `expected` goes alongside the command fields as `[{ "kind": "task", "id": "<id>", "values": { … } }]`. `values` accepts only `title`, `projectId`, `tagId`, `status`, `hiddenUntil`, `order` and `nextStep`. Any other key, such as `description` or `starred`, makes the whole write `invalid` ("Expected no excess property"), which is the likely reason earlier attempts failed. Values are compared exactly with the projected task, so copy them from a fresh read.
- A mismatched precondition returns `conflict` with "Reviewed values changed; refresh the target before writing", and writes nothing.
- A request ID reused with different input returns `invalid` ("Request ID belongs to different input or space"), which is why retries resend the journaled input.
