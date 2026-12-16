# News briefing

`scripts/news-briefing/` turns news homepages into a daily structured briefing. Files live in `briefings/`. The T3 news thread presents them.

## Fetch

`pnpm briefing:news` clears any generated files for the requested date, crawls the configured source homepages, extracts headline candidates locally, keeps the first 30 per source in page order, deduplicates by article URL, and writes compact metadata to `briefings/raw/YYYY-MM-DD.json` without fetching article pages.

Each candidate file stores one entry per unique article URL. Every article record includes `url`, `headline`, and `source`. Source regions are not included; the selection LLM assigns sections from each story’s subject and geographic relevance.

## Synthesis

The same command compares candidate files in `briefings/raw/` with final files in `briefings/`, invokes a read-only `codex exec` agent once to select stories from compact headline/URL metadata, fetches only those selected article bodies, writes the hydrated selection to `briefings/raw/YYYY-MM-DD-selection.json`, invokes Codex again to summarize that selection, and writes the final JSON.

The final file is `briefings/YYYY-MM-DD.json`: a `title` and `sections[]`, each with a `title` and `stories[]`. Each story has a `headline`, `body`, and `sources[]` with `name` and `url`. The pipeline then commits the final, raw, and selection files, rebases, and pushes.

## Scheduling and presentation

At 06:00 (Europe/Madrid), the morning job starts news generation and the personal briefing in parallel under one run lock. After the news job pushes the generated files, a T3 webhook creates a pinned `News briefing – YYYY-MM-DD` thread and unpins older news threads. The webhook credential is in `~/.config/morning-briefing/news-t3-webhook-url`. The [presentation prompt](../scripts/morning-briefing/prompts/news-presentation.prompt.md) controls the thread. Each briefing publishes independently. The scheduled job waits for both before releasing the lock.
