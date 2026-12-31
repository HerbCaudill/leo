# Parity sweep

The mini records DevResults e2e parity results continuously. The `Parity sweep` scheduled task starts at logon, elevated, and runs `scripts/windows/runBriefingJob.ps1 -Job parity-sweep`, which runs [loop.ts](../scripts/parity-sweep/loop.ts).

The loop keeps its own checkout, `C:\Code\DevResults\parity-sweep` (a worktree of the parity clone), on the latest `origin/main`, installs dependencies when the lockfile changes, and runs one `pnpm parity:sweep` pass after another. The pass itself, and the rule for what it publishes, live in devresults-next: see `apps/web/docs/e2e-parity.md`, "Continuous sweep".

State is in `~/.local/state/parity-sweep`: `status.json` for the current pass, `history.jsonl` for finished passes, and `parity-sweep.log` for output. Create a `paused` file there to stop between passes; delete it to resume.

## Legacy source

The sweep lane, the fix lanes and the seed profile (`mini-seed`) build legacy from `C:Codedevresults-production-source`. Since December 8, 2026, that checkout is on the local branch `parity/production-pseudonyms`: production (940c680a08) plus DevResults PR 7675 (the pseudonym catalog and translations endpoints) and one commit that sets `VibeResults.PseudonymManifestUrl` to http://127.0.0.1:8131/pseudonym-manifest.json. The loop serves that URL from its checkout (`apps/web/src/features/i18n/generated/pseudonymManifest.json`) through [serveManifest.ts](../scripts/parity-sweep/serveManifest.ts), because legacy reads the manifest when it starts, which can be before any new-app server is up. When you next move this checkout to a newer production commit, keep the manifest URL setting; drop the cherry-pick once production includes PR 7675. Moving it needs a reseed (`pnpm run lane mini-seed seed` in the sweep checkout's `tests/e2e`) while the sweep is paused.

## Shared fixture refresh

When a fixture change needs a shared backup refresh, the seed operator can put `seed-handoff.json` in the sweep state directory with the affected route keys in `routes` and an ISO deadline in `until`. Both repair queues leave those routes alone while they would be testing stale data. During the handoff, the sweep's `paused` file also holds new fix assignments. Existing agents finish normally. Wait for the full sweep and active restores to finish before seeding. The native SQL backup lock serializes promotion with any later restore. Release the pause after cleanup. Clear the handoff after both targets publish fresh results. An expired handoff has no effect.

## Fix agents

The heartbeat runs [dispatch.ts](../scripts/parity-sweep/dispatch.ts) on every run, before any model call. Two lanes fix new-app failures (`mini-route-check` on 9445 and `mini-review` on 9446). The `mini` lane on 9447 works through legacy failures, largest first. The legacy agent checks actual behavior, fixes tests and setup, and verifies changes on both apps. The sweep retries failing and unrecorded legacy scenarios before each full new-app run, so a shared helper fix earns credit even when the claim itself hasn't changed.

Only repairable failures count. The review records keep failures of claims that were later retired or rewritten, and they list approved differences from legacy as new-app failures. The dispatcher checks each recorded failure against the coverage report on port 8123, which knows the suite's current claims and approved differences. If that report can't be read, no agent starts and the heartbeat flags the report.

A running agent owns its route across both targets. When both queues want the same free route, legacy goes first. On the new app, regressions at an unchanged claim hash take priority over other failures. Each target waits a day before repeating an assignment, except that failed or interrupted agents get one retry. A free lane with eligible work gets a fresh Codex thread in the `agent` role. Agents push verified fixes to main and the sweep records results. Each agent runs `cleanup` on its lane when it finishes, because an idle lane holds memory the next agent needs. Assignments live in `~/.local/state/parity-sweep/fix-agents.json`.

### Writing planned claims

A lane with nothing to repair writes tests for planned claims (Herb decided, December 31, 2026). [countWritableClaims.ts](../scripts/parity-sweep/countWritableClaims.ts) ranks routes by the planned claims an agent can finish alone: those with no blocker, or one that starts with `SQL fixture`, `Fixture` or `Authoring readiness` and doesn't mention markup. Claims waiting for legacy markup or an outside service count once their blocker is removed from the spec. A route rests for three days after an authoring agent. The brief is [planned.prompt.md](../scripts/parity-sweep/planned.prompt.md).

The measure is `unwritten`, the claims still without a test, which the heartbeat derives from the report's totals. The written count is the wrong measure: from December 18 to 20, 2026, the only authoring thread wrote tests for claims nobody had planned, so that count could rise while the gap stayed at 1,337.

An agent that needs new SQL seed data proves it on its own lane and pushes a `parity-fixture/<route>` branch. Leo merges waiting branches together and reseeds once, following "Shared fixture refresh" above.

Before dispatching, it moves `parity-*` temp directories inactive for more than 24 hours, and worktrees belonging to settled, failed, or cancelled fix agents, into `~/.local/state/parity-sweep/trash`. Renaming is instant, while deleting a pnpm worktree takes many minutes on Windows, so a detached low-priority process empties the trash and the heartbeat never waits on it. The dispatcher skips starting new agents if less than 5 GiB is free on the worktree drive or less than 6 GiB of memory is available, and it starts at most one agent per heartbeat run. Each agent brings up its own worktree, lane and browsers; when several started together or memory ran short, the mini paged heavily, the T3 server stalled, and threads failed with SQLITE_BUSY (December 20, 2026).
