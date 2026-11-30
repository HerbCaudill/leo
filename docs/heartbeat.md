# Leo heartbeat

The `Leo heartbeat` task runs `scripts/heartbeat/run.ts` every 30 minutes through S4U and logs to `~/.local/state/leo/heartbeat.log`. Each run is a cheap headless `codex exec` on the `bulk` model role (currently GPT-6.1 Terra, low effort) that runs the quick checks in the `leo/Watching.md` checklist in the vault, so what to watch and what good looks like change there, not in code. It can only escalate. If it does, a second run on the `author` role (currently GPT-6.1 Sol, high effort) investigates and may act. The script only handles the lock, skipping an empty checklist, the journal, delivery and listing quiet top-level T3 sessions on the mini and the Mac for the checklist's session entry. Each finished run is reviewed once, and a sleeping Mac is skipped. Both run from the vault so this file doesn't load on every run.

When `Watching.md` names an e2e target (for example `**Target:** routeCheckPassing since 2026-11-02T11:30Z`), the script also reads that count from the coverage report's history. If it hasn't moved in 4 hours (counted from when the heartbeat first saw the current count, because the report rewrites past hours and can backdate a gain), its daily gain has halved two days running, or the report can't be read, the run skips the quick check and investigates, at most every 2 hours. A `quiet` result from that investigation becomes `needs_herb`, so a stalled result can't be explained away.

Every investigation result goes to `leo/log/YYYY-MM-DD.md`. Herb's T3 sidebar is his only inbox (his decision, November 11, 2026), so a `needs_herb` result never posts to the morning briefing. Instead the investigation names the thread that owns the decision and writes the question for Herb. The script sends that thread a message telling it to ask him, on the mini or the Mac, so the thread shows up waiting for his input. When no thread owns the decision, the script starts a new thread in the Leo project to ask. Each blocker is asked once. The investigation never asks Herb to lift a pause or stop he placed himself.

New messages from Lynne's agent in the [agent mailbox](agent-mailbox.md) also skip the quick check and go straight to an investigation, even when `Watching.md` is empty.

Red CI on devresults-next's main isn't the heartbeat's job: the model-free [CI watcher](ci-watch.md) on the Mac handles it.

Never use T3 scheduled tasks for this: they activate a session on every run. Daily follow-ups, checkup prods and team-drift flags run in the briefing's `leo` lane, which keeps `leo/Follow-ups.md` current and may write Gmail drafts.
