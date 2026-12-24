import { mkdirSync, writeFileSync } from "node:fs"
import { extname, join } from "node:path"

import { createTimeFormatter } from "../morning-briefing/createTimeFormatter.ts"
import { WHATSAPP_DIRECTORY } from "./constants.ts"
import { runOnMac } from "./runOnMac.ts"
import type { ChatMessage } from "./types.ts"

/** Save messages and their attachments in a new private folder, and answer the transcript's path. */
export async function saveDelivery(
  /** Messages to save, oldest first. */
  messages: ChatMessage[],
  /** Private folder that holds every delivery for this chat. */
  root: string,
): Promise<string> {
  const formatTime = createTimeFormatter("Europe/Madrid")
  const name = formatTime(messages[0].dateMs).replace(":", "").replace(" ", "T")
  const folder = join(root, `${name}-${messages[0].id}`)
  mkdirSync(folder, { recursive: true })

  const lines: string[] = []
  for (const message of messages) {
    const attachment = await saveAttachment(message, folder)
    const parts = [attachment, message.text].filter(Boolean).join(" ")
    const sender = message.fromMe ? "Herb" : message.sender
    lines.push(`**${formatTime(message.dateMs)} ${sender}:** ${parts}`)
  }
  const path = join(folder, "messages.md")
  writeFileSync(path, `${lines.join("\n\n")}\n`)
  return path
}

/** Copy one attachment from the Mac, and describe it for the transcript. */
async function saveAttachment(message: ChatMessage, folder: string): Promise<string> {
  if (!message.attachment) return ""
  const source = message.mediaPath
  if (!source || !SAFE_PATH.test(source)) return `[${message.attachment}, not on the Mac]`
  const file = `${message.id}${extname(source)}`
  const content = await runOnMac(`cat "$HOME/${WHATSAPP_DIRECTORY}/Message/${source}"`)
  writeFileSync(join(folder, file), content)
  return `[${message.attachment}: ${file}]`
}

/** The paths WhatsApp generates. Documents can carry a sender's file name, which mustn't reach a shell. */
const SAFE_PATH = /^Media\/[\w@./-]+$/
