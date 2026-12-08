# Parity sweep

The mini records DevResults e2e parity results continuously. The `Parity sweep` scheduled task starts at logon, elevated, and runs `scripts/windows/runBriefingJob.ps1 -Job parity-sweep`, which runs [loop.ts](../scripts/parity-sweep/loop.ts).

The loop keeps its own checkout, `C:\Code\DevResults\parity-sweep` (a worktree of the parity clone), on the latest `origin/main`, installs dependencies when the lockfile changes, and runs one `pnpm parity:sweep` pass after another. The pass itself, and the rule for what it publishes, live in devresults-next: see `apps/web/docs/e2e-parity.md`, "Continuous sweep".

State is in `~/.local/state/parity-sweep`: `status.json` for the current pass, `history.jsonl` for finished passes, and `parity-sweep.log` for output. Create a `paused` file there to stop between passes; delete it to resume.

## Fix agents

The heartbeat runs [dispatch.ts](../scripts/parity-sweep/dispatch.ts) on every run, before any model call. It keeps one fix agent on each fix lane (`mini-route-check`, `mini-review` and `mini`, on ports 9445 to 9447). Before dispatching, it prunes `parity-*` temp directories inactive for more than 24 hours and removes worktrees belonging to settled, failed, or cancelled fix agents, and skips starting new agents if less than 5 GiB is free on the worktree drive. When a lane's agent has finished, it starts a fresh Codex thread, in the `author` role, on the next route no agent has had in the last day. Routes with the most regressed claims come first: claims that passed in the ledger before the sweep began and now fail with the same test code, which usually share one cause. Then routes with the most failing claims. Each agent commits fixes straight to main; the sweep credits them. Assignments are in `~/.local/state/parity-sweep/fix-agents.json`.
