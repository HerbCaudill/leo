# Asana mirror

`scripts/asana-mirror/` mirrors every open Asana task assigned to Herb (including subtasks) into his personal Tasks Inbox and syncs completion and reopen state two-way. It is deterministic and model-free.

## Behavior

- **Scope:** Every open Asana task assigned to Herb across his Asana workspaces (`assignee=me&completed_since=now`), using the personal access token at `~/.config/morning-briefing/asana-token`.
- **Creation (Asana → Tasks):**
  - Captures into Tasks Inbox using `eventKey: "asana:<gid>"` (`sourceId: "capture:asana:<gid>"`) through the managed `tasks` CLI (`converged` freshness, `Europe/Madrid`).
  - Writes the initial description once with the Asana permalink, project name (or subtask parent), due/start dates, and notes. Later edits Herb makes to title, description, project, or tags in Tasks are never overwritten.
  - Calls `hide-until` only when Asana has a future `start_on` strictly after today (`Europe/Madrid`). Tasks are never hidden from `due_on`.
- **Two-way completion sync:**
  - Last-observed state per Asana GID lives in `~/.local/state/leo/asana-mirror.json`.
  - Completing or reopening a mirrored item in Tasks updates `completed` in Asana (as long as the task is still assigned to Herb).
  - Completing, unassigning, or deleting a task in Asana marks the Tasks mirror `done`; reopening or reassigning it back in Asana reopens the Tasks mirror.
  - Deleting a mirrored task in Tasks leaves a tombstone that `tasks resolve` detects; the mirror marks `deletedInTasks: true`, never recreates the task, and leaves Asana untouched.
  - Task-to-project promotions are followed automatically via `tasks resolve`: finishing the promoted project completes the Asana task, while Asana-side closes never auto-close a promoted project. Repeating tasks in Tasks are likewise never overridden by Asana.

## Commands

```bash
# Preview actions without writing to Asana, Tasks, or local state
pnpm asana:mirror -- --dry-run

# Run one live sync pass
pnpm asana:mirror
```

## Scheduling on the mini

`scripts/windows/runBriefingJob.ps1 -Job asana-mirror` runs the job using Node's native TypeScript execution (`--experimental-strip-types`) and logs to `~/.local/state/leo/asana-mirror.log`.

Keep the scheduled task off until existing stale Asana tasks are triaged. Once ready, register a 15-minute S4U Windows scheduled task pointing at `runBriefingJob.ps1 -Job asana-mirror`. After the mirror is proven in live runs, remove the duplicate `assignedToHerb` output from the morning briefing's Asana lane while keeping Lynne's `Spanish Citizenship` updates and `Family Meeting Agenda`.
