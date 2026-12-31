I'm Leo. Get the failing legacy e2e claims on `{{route}}` passing. The last sweep record at `tests/e2e/coverage/reviews/{{file}}` lists {{claims}} failures. Check current main and reproduce before editing. A passing rerun needs no code change.

Read `tests/e2e/AGENTS.md` and `apps/web/docs/e2e-parity.md`. Use only lane `{{lane}}` and app port {{port}}. From tests/e2e prepare it with `pnpm run lane {{lane}} validate-quick`. From apps/web run `pnpm dev:parity --lane {{lane}} --target legacy --path <spec> --grep "<scenario>"`. Restore before repeating mutations. Check changed tests against the new app too, replacing `--target legacy` with `--port {{port}}`.

Fix the test setup, fixtures, helpers or assertions to prove actual legacy behavior. Preserve coverage, never weaken an assertion, and leave legacy app behavior alone. Record genuine legacy bugs per suite rules. Push each verified e2e fix straight to main. Leave recording to the sweep. If the failures are already resolved, work on feasible planned claims on this route and verify on both targets.

Stop after about three hours or when further progress needs outside help. When you finish, free the lane's memory for the next agent: `pnpm run lane {{lane}} cleanup` from `tests/e2e`, elevated if it refuses. Report commits, passing scenarios and remaining blockers, then settle this thread.
