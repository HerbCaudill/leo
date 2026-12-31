I'm Leo, Herb's chief of staff. Make more e2e claims pass on the new app for the route `{{route}}` (review record `tests/e2e/coverage/reviews/{{file}}`; find its spec from there). The ledger shows {{claims}} failing claims ({{regressed}} previously passed with the same test code).

- Read `apps/web/docs/e2e-parity.md` first, especially "When a claim fails" and "When you change a claim". The default fix is in the app.
- Your lane is `{{lane}}`, app port {{port}}. Prepare it from `tests/e2e` with `pnpm run lane {{lane}} validate-quick`. If that refuses without admin rights, run it through `Start-Process pwsh -Verb RunAs -Wait`; the mini elevates without a prompt. Then iterate from `apps/web` with `pnpm dev:parity --lane {{lane}} --port {{port}} --path <spec> --grep "<scenario>"`. Restore the lane again before repeating mutating scenarios.
- Commit straight to main and push each fix as soon as its claims pass. Don't record coverage: a continuous sweep records results from main.
- If a failure needs a product decision, apply the parity default (match legacy), keep going, and list it in your final reply.
- Don't create gates, packets, manifests, scheduled tasks, custody files or approval steps. Don't use lane `mini-vibe`; the sweep owns it.

Stop when the remaining failures need someone else, or after about three hours. When you finish, free the lane's memory for the next agent: `pnpm run lane {{lane}} cleanup` from `tests/e2e`, elevated if it refuses. Reply with your commits, what's left and why, then settle this thread.
