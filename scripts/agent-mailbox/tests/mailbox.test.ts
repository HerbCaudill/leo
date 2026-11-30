import { describe, expect, it } from "vitest"

import { findMessagesForLeo, messageFileName } from "../mailbox.ts"

describe("findMessagesForLeo", () => {
  const file = (id: string, name: string) => ({ id, name })

  it("returns messages from Lynne's agent, oldest first", () => {
    const files = [
      file("b", "2026-12-02 0900 lynne-to-leo – Exam dates.md"),
      file("a", "2026-12-01 1415 lynne-to-leo – Calvin apostille.md"),
    ]
    expect(findMessagesForLeo({ files, handledIds: [] }).map(f => f.id)).toEqual(["a", "b"])
  })

  it("skips Leo's own messages, the README and messages already handled", () => {
    const files = [
      file("readme", "README.md"),
      file("mine", "2026-12-01 1000 leo-to-lynne – Calvin apostille.md"),
      file("done", "2026-12-01 1100 lynne-to-leo – Re Calvin apostille.md"),
      file("new", "2026-12-01 1200 lynne-to-leo – Birth certificates.md"),
    ]
    expect(findMessagesForLeo({ files, handledIds: ["done"] }).map(f => f.id)).toEqual(["new"])
  })

  it("keeps a message whose name doesn't follow the convention, so it isn't lost", () => {
    const files = [file("odd", "note for leo.md")]
    expect(findMessagesForLeo({ files, handledIds: [] }).map(f => f.id)).toEqual(["odd"])
  })
})

describe("messageFileName", () => {
  it("names a message by Madrid time, sender, recipient and subject", () => {
    expect(
      messageFileName({
        to: "lynne",
        subject: "Calvin apostille",
        now: new Date("2026-12-01T13:15:00Z"),
      }),
    ).toBe("2026-12-01 1415 leo-to-lynne – Calvin apostille.md")
  })

  it("removes characters that can't appear in a file name", () => {
    expect(
      messageFileName({
        to: "lynne",
        subject: "Fees: 790/012?",
        now: new Date("2026-12-01T09:05:00Z"),
      }),
    ).toBe("2026-12-01 1005 leo-to-lynne – Fees 790012.md")
  })
})
