import { homedir } from "node:os"
import { dirname, join } from "node:path"
import { DatabaseSync } from "node:sqlite"

import { createTimeFormatter } from "./createTimeFormatter.ts"
import type { LocalConversation, LocalMessagesSource } from "./types.ts"

/**
 * Read recent WhatsApp conversations from WhatsApp Desktop's local store on the Mac. Reading
 * the database never marks chats read or sends receipts, and works with the screen locked.
 */
export function readWhatsAppMessages(
  /** Time window and optional fixture path. */
  args: {
    /** Earliest message to include. */
    since: Date
    /** Time zone for transcript timestamps. */
    timeZone: string
    /** ChatStorage database; defaults to the signed-in user's WhatsApp Desktop store. */
    databasePath?: string
  },
): LocalMessagesSource {
  const databasePath = args.databasePath ?? DEFAULT_DATABASE_PATH
  let rows: MessageRow[]
  try {
    const database = new DatabaseSync(databasePath, { readOnly: true })
    try {
      rows = database
        .prepare(MESSAGES_QUERY)
        .all(args.since.getTime() / 1000 - APPLE_EPOCH_SECONDS) as unknown as MessageRow[]
    } finally {
      database.close()
    }
  } catch (error) {
    return {
      source: "WhatsApp",
      status: "unavailable",
      reason: `Could not read WhatsApp Desktop's store at ${databasePath} (${error instanceof Error ? error.message : String(error)})`,
      conversations: [],
    }
  }

  const contactName = readContactNames(join(dirname(databasePath), "ContactsV2.sqlite"))
  const formatTime = createTimeFormatter(args.timeZone)
  const chats = new Map<number, { name: string; archived: boolean; lines: string[] }>()
  for (const row of rows) {
    const line = describeMessage(row)
    if (line === undefined) continue
    const chat = chats.get(row.chatId) ?? {
      name: row.chatName || phoneNumber(row.chatJid) || "Unnamed chat",
      archived: row.archived === 1,
      lines: [],
    }
    const sender = row.fromMe ? "You" : senderName(row, chat.name, contactName)
    chat.lines.push(`${formatTime(row.dateMs)} ${sender}: ${line}`)
    chats.set(row.chatId, chat)
  }

  const conversations: LocalConversation[] = [...chats.values()].map(chat => ({
    name: chat.name,
    ...(chat.archived ? { archived: true } : {}),
    transcript: chat.lines.slice(-MAX_LINES_PER_CONVERSATION).join("\n"),
  }))
  return { source: "WhatsApp", status: "complete", conversations }
}

/** Render one message, or skip system events such as joins and encryption notices. */
function describeMessage(row: MessageRow): string | undefined {
  if (SYSTEM_TYPES.has(row.type)) return undefined
  const text = (row.text || row.caption)?.trim()
  const label = MEDIA_LABELS[row.type] ?? (row.type === TEXT || row.type === LINK ? "" : "[other]")
  return [label, text].filter(Boolean).join(" ") || undefined
}

/** Name a sender from WhatsApp's contact data, then their own profile name, then their number. */
function senderName(
  /** The message being attributed. */
  row: MessageRow,
  /** The chat's name, which names the other person in a direct chat. */
  chatName: string,
  /** Address book lookup by WhatsApp ID. */
  contactName: (jid: string) => string | undefined,
): string {
  if (!row.isGroup) return chatName
  return (
    (row.memberJid ? contactName(row.memberJid) : undefined) ||
    row.memberName ||
    row.memberFirstName ||
    (row.pushName ? `~${row.pushName}` : undefined) ||
    phoneNumber(row.memberJid) ||
    "Unknown"
  )
}

/**
 * Map WhatsApp IDs to address book names. Group members usually appear under privacy IDs
 * (`…@lid`) with blank names, so this is the only way to name most of them.
 */
function readContactNames(
  /** WhatsApp Desktop's ContactsV2 database. */
  path: string,
): (jid: string) => string | undefined {
  const names = new Map<string, string>()
  try {
    const database = new DatabaseSync(path, { readOnly: true })
    try {
      for (const row of database.prepare(CONTACTS_QUERY).all() as unknown as ContactRow[]) {
        const name =
          row.fullName ||
          [row.givenName, row.lastName].filter(Boolean).join(" ") ||
          row.businessName
        if (!name) continue
        if (row.lid) names.set(row.lid, name)
        if (row.whatsAppId) names.set(row.whatsAppId, name)
      }
    } finally {
      database.close()
    }
  } catch {
    // An unreadable address book leaves members named by their profile names, which is safe.
  }
  return jid => names.get(jid)
}

/** Turn a phone-based WhatsApp ID into a dialable number; other IDs carry no number. */
function phoneNumber(jid: string | null): string | undefined {
  const match = jid?.match(/^(\d+)@s\.whatsapp\.net$/)
  return match ? `+${match[1]}` : undefined
}

// CONSTANTS

const DEFAULT_DATABASE_PATH = join(
  homedir(),
  "Library/Group Containers/group.net.whatsapp.WhatsApp.shared/ChatStorage.sqlite",
)

/** Seconds between the Unix epoch and Apple's 2001-01-01 reference date. */
const APPLE_EPOCH_SECONDS = 978_307_200

/** Keep long group chats readable for the gather agent. */
const MAX_LINES_PER_CONVERSATION = 200

const TEXT = 0
const LINK = 7

/** Group notices and call or security events. */
const SYSTEM_TYPES = new Set([6, 10])

const MEDIA_LABELS: Record<number, string> = {
  1: "[image]",
  2: "[video]",
  3: "[voice note]",
  4: "[contact]",
  5: "[location]",
  8: "[document]",
  11: "[GIF]",
  15: "[sticker]",
}

/** Session types 0 (direct), 1 (group) and 4 (community announcements); 2 and 3 are broadcasts and status updates. */
const MESSAGES_QUERY = `
  SELECT
    CAST(ROUND((m.ZMESSAGEDATE + ${APPLE_EPOCH_SECONDS}) * 1000) AS INTEGER) AS dateMs,
    m.ZISFROMME AS fromMe,
    m.ZMESSAGETYPE AS type,
    m.ZTEXT AS text,
    m.ZPUSHNAME AS pushName,
    i.ZTITLE AS caption,
    s.Z_PK AS chatId,
    s.ZPARTNERNAME AS chatName,
    s.ZCONTACTJID AS chatJid,
    s.ZARCHIVED AS archived,
    s.ZSESSIONTYPE IN (1, 4) AS isGroup,
    g.ZCONTACTNAME AS memberName,
    g.ZFIRSTNAME AS memberFirstName,
    g.ZMEMBERJID AS memberJid
  FROM ZWAMESSAGE m
  JOIN ZWACHATSESSION s ON s.Z_PK = m.ZCHATSESSION
  LEFT JOIN ZWAGROUPMEMBER g ON g.Z_PK = m.ZGROUPMEMBER
  LEFT JOIN ZWAMEDIAITEM i ON i.Z_PK = m.ZMEDIAITEM
  WHERE m.ZMESSAGEDATE >= ?
    AND s.ZSESSIONTYPE IN (0, 1, 4)
    AND COALESCE(s.ZREMOVED, 0) = 0
  ORDER BY m.ZMESSAGEDATE
`

const CONTACTS_QUERY = `
  SELECT
    ZFULLNAME AS fullName,
    ZGIVENNAME AS givenName,
    ZLASTNAME AS lastName,
    ZBUSINESSNAME AS businessName,
    ZLID AS lid,
    ZWHATSAPPID AS whatsAppId
  FROM ZWAADDRESSBOOKCONTACT
`

// TYPES

type MessageRow = {
  dateMs: number
  fromMe: number
  type: number
  text: string | null
  pushName: string | null
  caption: string | null
  chatId: number
  chatName: string | null
  chatJid: string | null
  archived: number
  isGroup: number
  memberName: string | null
  memberFirstName: string | null
  memberJid: string | null
}

type ContactRow = {
  fullName: string | null
  givenName: string | null
  lastName: string | null
  businessName: string | null
  lid: string | null
  whatsAppId: string | null
}
