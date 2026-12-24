import { describe, expect, it } from "vitest"

import { selectDelivery } from "../selectDelivery.ts"
import type { ChatMessage } from "../types.ts"

const NOW = Date.UTC(2026, 11, 24, 16, 0)

describe("selectDelivery", () => {
  it("delivers new messages once the chat has gone quiet", () => {
    const messages = [message(1, 30), message(2, 15)]
    expect(selectDelivery(messages, [], NOW)).toEqual(messages)
  })

  it("leaves out messages that were already delivered", () => {
    expect(ids(selectDelivery([message(1, 30), message(2, 15)], [1], NOW))).toEqual([2])
  })

  it("waits while messages are still arriving", () => {
    expect(selectDelivery([message(1, 30), message(2, 3)], [], NOW)).toEqual([])
  })

  it("stops waiting when a long exchange has held messages for an hour", () => {
    expect(ids(selectDelivery([message(1, 65), message(2, 3)], [], NOW))).toEqual([1, 2])
  })

  it("holds Herb's own messages until the other person writes", () => {
    const mine = { ...message(1, 30), fromMe: true }
    expect(selectDelivery([mine], [], NOW)).toEqual([])
    expect(ids(selectDelivery([mine, message(2, 15)], [], NOW))).toEqual([1, 2])
  })

  it("puts messages in the order they were sent, whatever their IDs", () => {
    expect(ids(selectDelivery([message(5, 15), message(9, 20)], [], NOW))).toEqual([9, 5])
  })
})

/** A message from the other person, sent some minutes before now. */
function message(id: number, minutesAgo: number): ChatMessage {
  return { id, dateMs: NOW - minutesAgo * 60_000, fromMe: false, sender: "Ada", text: "Hello" }
}

/** The IDs, for comparing order. */
function ids(messages: ChatMessage[]): number[] {
  return messages.map(({ id }) => id)
}
