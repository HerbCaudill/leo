# Parity sweep

The mini records DevResults e2e parity results continuously. The `Parity sweep` scheduled task starts at logon, elevated, and runs `scripts/windows/runBriefingJob.ps1 -Job parity-sweep`, which runs [loop.ts](../scripts/parity-sweep/loop.ts).

The loop keeps its own checkout, `C:\Code\DevResults\parity-sweep` (a worktree of the parity clone), on the latest `origin/main`, installs dependencies when the lockfile changes, and runs one `pnpm parity:sweep` pass after another. The pass itself, and the rule for what it publishes, live in devresults-next: see `apps/web/docs/e2e-parity.md`, "Continuous sweep".

State is in `~/.local/state/parity-sweep`: `status.json` for the current pass, `history.jsonl` for finished passes, and `parity-sweep.log` for output. Create a `paused` file there to stop between passes; delete it to resume.

## Legacy source

The sweep lane, the fix lanes and the seed profile (`mini-seed`) build legacy from `C:Codedevresults-production-source`. Since December 8, 2026, that checkout is on the local branch `parity/production-pseudonyms`: production (940c680a08) plus DevResults PR 7675 (the pseudonym catalog and translations endpoints) and one commit that sets `VibeResults.PseudonymManifestUrl` to http://127.0.0.1:8131/pseudonym-manifest.json. The loop serves that URL from its checkout (`apps/web/src/features/i18n/generated/pseudonymManifest.json`) through [serveManifest.ts](../scripts/parity-sweep/serveManifest.ts), because legacy reads the manifest when it starts, which can be before any new-app server is up. When you next move this checkout to a newer production commit, keep the manifest URL setting; drop the cherry-pick once production includes PR 7675. Moving it needs a reseed (`pnpm run lane mini-seed seed` in the sweep checkout's `tests/e2e`) while the sweep is paused.

## Fix agents

The heartbeat runs [dispatch.ts](../scripts/parity-sweep/dispatch.ts) on every run, before any model call. It keeps one fix agent on each fix lane (`mini-route-check`, `mini-review` and `mini`, on ports 9445 to 9447). Before dispatching, it prunes `parity-*` temp directories inactive for more than 24 hours and removes worktrees belonging to settled, failed, or cancelled fix agents, and skips starting new agents if less than 5 GiB is free on the worktree drive. When a lane's agent has finished, it starts a fresh Codex thread, in the `author` role, on the next route no agent has had in the last day. Routes with the most regressed claims come first: claims that passed in the ledger before the sweep began and now fail with the same test code, which usually share one cause. Then routes with the most failing claims. Each agent commits fixes straight to main; the sweep credits them. Assignments are in `~/.local/state/parity-sweep/fix-agents.json`.
