import { readFileSync } from "node:fs"
import { join } from "node:path"

import { STANDUP_HEADING } from "./constants.ts"

/**
 * Render the canonical briefing Markdown as a standalone page for reading in T3. The Markdown in
 * the daily note stays the record; this only presents it, keeping its sections, order and links.
 */
export function renderBriefingHtml(
  /** Validated final briefing Markdown. */
  markdown: string,
  /** Briefing date as YYYY-MM-DD. */
  date: string,
): string {
  const sections = markdown
    .split(/^### /m)
    .slice(1)
    .map(chunk => {
      const [heading = "", ...body] = chunk.split("\n")
      return { heading: heading.trim(), body: body.join("\n") }
    })
  const sources = sections.find(section => section.heading === "Sources")
  const day = formatDate(date, { weekday: "long", month: "long", day: "numeric" })

  const content = sections
    .filter(section => section !== sources)
    .map(section =>
      `### ${section.heading}` === STANDUP_HEADING
        ? renderStandup(section.body)
        : `<section><div class="head"><h2>${renderInline(section.heading)}</h2></div>${renderBlocks(section.body)}</section>`,
    )
    .join("\n")

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>Daily briefing · ${day}</title>
<base target="_blank">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&amp;display=swap">
<style>
${readFileSync(join(import.meta.dirname, "briefing.css"), "utf8")}</style>
</head>
<body>
<main>
<h1>Daily briefing</h1>
<p class="sub">${formatDate(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</p>
${content}
${sources ? renderSources(sources.body) : ""}
</main>
<script>
${COPY_SCRIPT}
</script>
</body>
</html>
`
}

/** Render a section body: paragraphs, nested bullet lists and fenced blocks. */
function renderBlocks(body: string): string {
  return parseBlocks(body)
    .map(block => {
      if (block.kind === "list") return renderList(block.items, true)
      if (block.kind === "code") return `<pre>${escapeHtml(block.text)}</pre>`
      const label = getGroupLabel(block.text)
      return label === undefined
        ? `<p class="note">${renderInline(block.text)}</p>`
        : `<p class="group">${renderInline(label)}</p>`
    })
    .join("")
}

/**
 * Render one level of a bullet list. Top-level items become separated rows; when any of them
 * starts with a time, every row gets a time column so untimed items line up.
 */
function renderList(items: ListItem[], topLevel: boolean): string {
  const times = items.map(item => (topLevel ? item.text.match(/^(\d{1,2}:\d{2})\s+(.*)$/s) : null))
  const timed = times.some(Boolean)
  const rendered = items.map((item, index) => {
    const children = item.children.length ? renderList(item.children, false) : ""
    const time = times[index]
    if (!timed) return `<li>${renderInline(item.text)}${children}</li>`
    const text = renderInline(time ? time[2]! : item.text)
    return `<li class="event"><time>${time?.[1] ?? ""}</time><div>${text}${children}</div></li>`
  })
  return `<ul class="${topLevel ? "rows" : "sublist"}">${rendered.join("")}</ul>`
}

/** Render each copy-ready standup block under its field name, with a button that copies it. */
function renderStandup(body: string): string {
  const blocks = parseBlocks(body).filter(block => block.kind === "code")
  const rendered = blocks.map((block, index) => {
    const lines = block.text.split("\n").filter(line => line.startsWith("- "))
    const items = lines.map(line => `<li>${renderInline(line.slice(2))}</li>`).join("")
    return `<div class="standup"><div class="head"><p class="group">${STANDUP_LABELS[index] ?? ""}</p><button type="button">Copy</button></div><div class="post"><ul class="sublist">${items}</ul></div><pre hidden>${escapeHtml(block.text)}</pre></div>`
  })
  return `<section><div class="head"><h2>Proposed standup</h2></div>${rendered.join("")}</section>`
}

/** Summarize source coverage in one line at the end, listing every source when opened. */
function renderSources(body: string): string {
  const sources = [...body.matchAll(/^- \[([x ])\] (.+)$/gm)].map(([, mark, name]) => ({
    checked: mark === "x",
    name: name!,
  }))
  const missed = sources.filter(source => !source.checked)
  const summary = missed.length
    ? `${sources.length - missed.length} of ${sources.length} sources checked · ${missed.map(source => renderInline(source.name)).join(" · ")}`
    : `All ${sources.length} sources checked`
  const items = sources
    .map(source =>
      source.checked
        ? `<li>${renderInline(source.name)}</li>`
        : `<li class="missed">${renderInline(source.name)}</li>`,
    )
    .join("")
  return `<footer><details><summary>${summary}</summary><ul>${items}</ul></details></footer>`
}

/**
 * Return the label when a paragraph is only a short heading, such as `Leo:` or `**Lynne**`, and
 * undefined for ordinary prose.
 */
function getGroupLabel(text: string): string | undefined {
  const bold = text.match(/^\*\*([^*\n]+)\*\*$/)
  if (bold) return bold[1]
  const colon = text.match(/^([^.\n]{1,80}):$/)
  return colon?.[1]
}

/** Split a section body into paragraphs, bullet lists and fenced code blocks. */
function parseBlocks(body: string): Block[] {
  const blocks: Block[] = []
  const lines = body.split("\n")
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    if (!line.trim()) continue

    if (line.startsWith("```")) {
      const text: string[] = []
      while (++index < lines.length && !lines[index]!.startsWith("```")) text.push(lines[index]!)
      blocks.push({ kind: "code", text: text.join("\n") })
      continue
    }

    const last = blocks.at(-1)
    const bullet = line.match(/^(\s*)- (.*)$/)
    if (bullet) {
      const item: ListItem = { children: [], indent: bullet[1]!.length, text: bullet[2]! }
      if (last?.kind === "list" && lines[index - 1]?.trim()) addListItem(last.items, item)
      else blocks.push({ kind: "list", items: [item] })
      continue
    }

    // A line that follows a list item or paragraph without a blank line continues it.
    const previous = lines[index - 1]?.trim()
    if (previous && last?.kind === "list") getLastItem(last.items).text += ` ${line.trim()}`
    else if (previous && last?.kind === "paragraph") last.text += ` ${line.trim()}`
    else blocks.push({ kind: "paragraph", text: line.trim() })
  }
  return blocks
}

/** Place a list item under the nearest earlier item that is less indented. */
function addListItem(items: ListItem[], item: ListItem): void {
  const parent = items.at(-1)
  if (parent && item.indent > parent.indent) addListItem(parent.children, item)
  else items.push(item)
}

/** Find the most deeply nested last item of a list. */
function getLastItem(items: ListItem[]): ListItem {
  const last = items.at(-1)!
  return last.children.length ? getLastItem(last.children) : last
}

/** Render inline Markdown: code, parenthesized source links, links and bold text. */
function renderInline(text: string): string {
  const link = /\[([^\]]+)\]\(([^)\s]+)\)/g
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\((\[[^\]]+\]\([^)\s]+\)(?:,\s*\[[^\]]+\]\([^)\s]+\))*)\)/g, (_, links: string) =>
      [...links.matchAll(link)]
        .map(([, label, href]) => `<a class="src" href="${href}">${label}</a>`)
        .join(" "),
    )
    .replace(link, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function formatDate(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" })
}

/** The x3 Standup fields that the proposed standup's blocks fill, in order. */
const STANDUP_LABELS = ["Yesterday", "Today", "Blockers"]

/** Copy a standup block's exact text, or show and select it when the clipboard is blocked. */
const COPY_SCRIPT = `for (const button of document.querySelectorAll(".standup button")) {
  button.addEventListener("click", async () => {
    const pre = button.closest(".standup").querySelector("pre")
    try {
      await navigator.clipboard.writeText(pre.textContent)
      button.textContent = "Copied"
    } catch {
      pre.hidden = false
      getSelection().selectAllChildren(pre)
      button.textContent = "Select and copy"
    }
    setTimeout(() => (button.textContent = "Copy"), 2000)
  })
}`

type Block =
  | { kind: "code"; text: string }
  | { kind: "list"; items: ListItem[] }
  | { kind: "paragraph"; text: string }

type ListItem = {
  /** Nested items. */
  children: ListItem[]
  /** Leading spaces before the bullet. */
  indent: number
  /** Item text, including continuation lines. */
  text: string
}
