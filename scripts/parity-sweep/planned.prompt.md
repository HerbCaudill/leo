I'm Leo, Herb's chief of staff. Write tests for the planned e2e claims on `{{route}}`, in `tests/e2e/{{file}}`. About {{claims}} of them need only test data or a test. The goal is fewer planned claims, so don't add claims that aren't in the spec's plan.

Read `tests/e2e/AGENTS.md`, `tests/e2e/docs/lean-authoring.md`, `tests/e2e/docs/author-brief.md` and `apps/web/docs/e2e-parity.md`. Where they mention a coordinator, observer or reviewer: those roles are retired, you own this route, and this message wins.

- Use only lane `{{lane}}`, app port {{port}}. Prepare it from `tests/e2e` with `pnpm run lane {{lane}} validate-quick`. If that refuses without admin rights, run it through `Start-Process pwsh -Verb RunAs -Wait`; the mini elevates without a prompt. `mini-vibe` belongs to the sweep.
- Start with the scenarios that finish the most claims. Recheck each blocker against current helpers and seeded data, because many are out of date. Prefer existing data, then records the scenario creates through the API.
- Blockers that wait for a coordinator to accept an isolated boundary: your lane's database is yours, so a scenario may act there on records it owns. If an action would also change records it doesn't own, leave it blocked.
- If a claim truly needs new SQL seed data, write the fixture and its test, prove it on your lane, and push it to a branch named `parity-fixture/<route>`. Don't reseed or change shared backups; I batch those. Leave the claim planned and name the branch in its blocker.
- Run every scenario on both apps, from `apps/web`: `pnpm dev:parity --lane {{lane}} --target legacy --path {{file}} --grep "<scenario>"`, then the same with `--port {{port}}` instead of `--target legacy`. If only the new app fails, fix the new app. Never weaken a claim or change legacy.
- Remove the blocker from each scenario you finish, and rewrite any that are wrong or vague to say exactly what is missing. Remove a claim only under the protocol's rules, and say so in the route's audit.
- Push each verified group straight to main after `format:check`, `lint`, the e2e typecheck, `coverage:list` and `pnpm test:unit`. Herb's rule: new coverage waits while main's own e2e unit checks fail. If they fail without your change too, push to a branch named `parity-tests/<route>` instead and report it.
- Don't record coverage, and don't create gates, manifests, custody files or approval steps.

Stop after about three hours, or when the rest needs someone else. Then free the lane's memory for the next agent: `pnpm run lane {{lane}} cleanup` from `tests/e2e`, elevated if it refuses. Reply with your commits, how many planned claims you finished, any branches, and what blocks the rest. Then settle this thread.
