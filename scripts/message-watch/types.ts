/** One message in a watched chat, as WhatsApp Desktop stores it. */
export type ChatMessage = {
  /** Row ID in WhatsApp's store. */
  id: number
  /** When it was sent, in epoch milliseconds. */
  dateMs: number
  /** Whether Herb sent it. */
  fromMe: boolean
  /** Who sent it, when it wasn't Herb. */
  sender: string
  /** Text or caption. */
  text: string
  /** What kind of attachment it has, such as `image`. */
  attachment?: string
  /** The attachment's path within WhatsApp's media folder. Missing until the Mac downloads it. */
  mediaPath?: string
}

/** A chat to watch and the thread that handles it. */
export type Watch = {
  /** The chat's exact name in WhatsApp. */
  chat: string
  /** T3 thread on the mini to wake. */
  threadId: string
  /** Private folder for transcripts and attachments. */
  folder: string
  /** What the thread should do with new messages. */
  purpose: string
}
