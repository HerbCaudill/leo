import { describe, expect, test } from "vitest"

import { renderBriefingHtml } from "../renderBriefingHtml.ts"

const briefing = `## Daily briefing

### Sources

- [x] Primary calendar
- [x] Gmail
- [ ] Discord (needs you to review a terms update)

### Calendar

- 15:00 **[Ashe:Herb](https://calendar.example/event?eid=1&ctz=Europe/Madrid)** (1h)
  - Ashe hasn't responded.
- 16:00 **[Engineering meeting](https://calendar.example/event?eid=2)** (1h)

**Lynne**

- 10:30 Onboarding consult
- Therapy 11:00–12:00

No Barcelona time has been scheduled for December.

### Open issues

Leo:

- **Movistar router** – The return is due tomorrow. ([Tracking](https://track.example/1))
- **BuscaCita** – No reply. ([Draft](https://mail.example/a), [Task](https://tasks.example/b))

### Yesterday

- **DevResults Next**
  - Route-scan fix merged
- **Tesla** – ITV booked for <February 3>

### Proposed standup

\`\`\`text
- DevResults Next: E2E parity is up to 88%.
- x3: Shipped *Standup* reactions.
\`\`\`

\`\`\`text
- DevResults Next: Landing the Excel fix.
\`\`\`

### New tasks

- [Tell Oriol when you'll be at Tamariu](https://tasks.example/c)
`

describe("renderBriefingHtml", () => {
  const html = renderBriefingHtml(briefing, "2026-12-18")

  test("titles the page with the briefing's date", () => {
    expect(html).toContain("<title>Daily briefing · Friday, December 18</title>")
    expect(html).toContain("Friday, December 18, 2026")
  })

  test("keeps every link from the Markdown", () => {
    for (const href of [
      "https://calendar.example/event?eid=1&amp;ctz=Europe/Madrid",
      "https://calendar.example/event?eid=2",
      "https://track.example/1",
      "https://mail.example/a",
      "https://tasks.example/b",
      "https://tasks.example/c",
    ])
      expect(html).toContain(`href="${href}"`)
  })

  test("shows the sections in order, with sources summarized at the end", () => {
    const order = ["Calendar", "Open issues", "Yesterday", "Proposed standup", "New tasks"].map(
      heading => html.indexOf(`<h2>${heading}</h2>`),
    )
    expect(order.every(index => index > 0)).toBe(true)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(html).not.toContain("<h2>Sources</h2>")
    expect(html.indexOf("2 of 3 sources checked")).toBeGreaterThan(order.at(-1)!)
    expect(html).toContain("Discord (needs you to review a terms update)")
  })

  test("sets calendar times apart and turns source links into quiet labels", () => {
    expect(html).toContain("<time>15:00</time>")
    expect(html).toContain('<li class="event"><time></time><div>Therapy 11:00–12:00</div></li>')
    expect(html).toContain('<a class="src" href="https://track.example/1">Tracking</a>')
    expect(html).toContain('<a class="src" href="https://mail.example/a">Draft</a>')
    expect(html).toContain('<a class="src" href="https://tasks.example/b">Task</a>')
  })

  test("turns short label lines into group headings", () => {
    expect(html).toContain('<p class="group">Leo</p>')
    expect(html).toContain('<p class="group">Lynne</p>')
    expect(html).toContain('<p class="note">No Barcelona time has been scheduled for December.</p>')
  })

  test("escapes text from the briefing", () => {
    expect(html).toContain("ITV booked for &lt;February 3&gt;")
    expect(html).not.toContain("<February 3>")
  })

  test("labels each standup block and keeps its exact text for copying", () => {
    expect(html).toContain('<p class="group">Yesterday</p>')
    expect(html).toContain('<p class="group">Today</p>')
    expect(html).toContain(
      "<pre hidden>- DevResults Next: E2E parity is up to 88%.\n- x3: Shipped *Standup* reactions.</pre>",
    )
    expect(html).toContain("<pre hidden>- DevResults Next: Landing the Excel fix.</pre>")
    expect(html.match(/<button type="button"/g)).toHaveLength(2)
  })
})
