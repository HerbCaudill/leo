import type { ChatMessage } from "./types.ts"

/** Choose the messages to hand over now, oldest first, or none while it's better to wait. */
export function selectDelivery(
  /** Recent messages in the chat. */
  messages: ChatMessage[],
  /** IDs already handed over. */
  deliveredIds: number[],
  /** The current time in epoch milliseconds. */
  now: number,
): ChatMessage[] {
  const pending = messages
    .filter(({ id }) => !deliveredIds.includes(id))
    .toSorted((a, b) => a.dateMs - b.dateMs)
  const firstReceived = pending.find(({ fromMe }) => !fromMe)
  if (!firstReceived) return []

  const isQuiet = now - pending[pending.length - 1].dateMs >= QUIET_MS
  const isOverdue = now - firstReceived.dateMs >= LONGEST_WAIT_MS
  return isQuiet || isOverdue ? pending : []
}

/** People send a burst of photos and notes, so let it finish. */
const QUIET_MS = 10 * 60_000

/** Don't hold messages longer than this, even in a long exchange. */
const LONGEST_WAIT_MS = 60 * 60_000
