/** Drive folder `Family/Residence & citizenship/Agent mailbox`, shared with Lynne. */
export const MAILBOX_FOLDER_ID = "1-p9HfwdtGLXmamXqiSw5aKO207lMT2Lf"

const README_NAME = "README.md"
const SENDER = "leo"

/**
 * Pick the mailbox files Leo hasn't handled yet. Anything not written by Leo counts, including a
 * file whose name doesn't follow the convention, so a misnamed message still gets read.
 */
export function findMessagesForLeo<T extends MailboxFile>(args: {
  /** Every file in the mailbox folder. */
  files: T[]
  /** Drive IDs of messages Leo has already handled. */
  handledIds: string[]
}): T[] {
  return args.files
    .filter(file => file.name !== README_NAME)
    .filter(file => !file.name.toLowerCase().includes(` ${SENDER}-to-`))
    .filter(file => !args.handledIds.includes(file.id))
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Name a message from Leo: `YYYY-MM-DD HHMM leo-to-<recipient> – <subject>.md`, in Madrid time. */
export function messageFileName(args: {
  /** Recipient agent's name, such as `lynne`. */
  to: string
  /** Short subject. */
  subject: string
  /** Send time. */
  now: Date
}): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Madrid",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(args.now)
      .map(part => [part.type, part.value]),
  )
  const subject = args.subject.replace(/[\\/:*?"<>|]/g, "").trim()
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}${parts.minute} ${SENDER}-to-${args.to} – ${subject}.md`
}

export type MailboxFile = {
  /** Drive file ID. */
  id: string
  /** File name. */
  name: string
}
