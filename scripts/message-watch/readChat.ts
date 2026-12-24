import { LOOKBACK_DAYS, WHATSAPP_DIRECTORY } from "./constants.ts"
import { runOnMac } from "./runOnMac.ts"
import type { ChatMessage } from "./types.ts"

/**
 * Read a WhatsApp chat's recent messages from the Mac's local store. This never marks anything
 * read or sends receipts.
 */
export async function readChat(
  /** The chat's exact name. */
  chat: string,
): Promise<ChatMessage[]> {
  const output = await runOnMac(
    `sqlite3 -readonly -json "$HOME/${WHATSAPP_DIRECTORY}/ChatStorage.sqlite"`,
    getQuery(chat),
  )
  // sqlite3 prints nothing at all when there are no rows.
  const rows = JSON.parse(output.toString("utf8").trim() || "[]") as Row[]
  return rows.map(row => ({
    id: row.id,
    dateMs: row.dateMs,
    fromMe: row.fromMe === 1,
    sender: chat,
    text: row.text ?? "",
    ...(row.type in ATTACHMENTS ? { attachment: ATTACHMENTS[row.type] } : {}),
    ...(row.mediaPath ? { mediaPath: row.mediaPath } : {}),
  }))
}

/** The query for one direct chat's messages, leaving out calls and system notices. */
function getQuery(chat: string): string {
  return `
    SELECT
      m.Z_PK AS id,
      CAST(ROUND((m.ZMESSAGEDATE + ${APPLE_EPOCH_SECONDS}) * 1000) AS INTEGER) AS dateMs,
      m.ZISFROMME AS fromMe,
      m.ZMESSAGETYPE AS type,
      COALESCE(m.ZTEXT, i.ZTITLE) AS text,
      i.ZMEDIALOCALPATH AS mediaPath
    FROM ZWAMESSAGE m
    JOIN ZWACHATSESSION s ON s.Z_PK = m.ZCHATSESSION
    LEFT JOIN ZWAMEDIAITEM i ON i.Z_PK = m.ZMEDIAITEM
    WHERE s.ZPARTNERNAME = '${chat.replaceAll("'", "''")}'
      AND s.ZSESSIONTYPE = 0
      AND m.ZMESSAGETYPE IN (0, 7, ${Object.keys(ATTACHMENTS).join(", ")})
      AND m.ZMESSAGEDATE + ${APPLE_EPOCH_SECONDS}
        >= CAST(strftime('%s', 'now', '-${LOOKBACK_DAYS} days') AS INTEGER)
    ORDER BY m.ZMESSAGEDATE;
  `
}

/** Seconds between the Unix epoch and Apple's, January 1, 2001. */
const APPLE_EPOCH_SECONDS = 978_307_200

/** WhatsApp's message types that carry a file. */
const ATTACHMENTS: Record<number, string> = {
  1: "image",
  2: "video",
  3: "voice note",
  8: "document",
}

type Row = {
  id: number
  dateMs: number
  fromMe: number
  type: number
  text: string | null
  mediaPath: string | null
}
