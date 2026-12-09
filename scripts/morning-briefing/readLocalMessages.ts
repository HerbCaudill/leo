import { join } from "node:path"

import { MAC_EXPORT_FILES, MORNING_BRIEFING_STATE_DIRECTORY_PATH } from "./constants.ts"
import { readAppleMessages } from "./readAppleMessages.ts"
import { readMacMessagesArtifact } from "./readMacMessagesArtifact.ts"
import { readSignalMessages } from "./readSignalMessages.ts"
import { readWhatsAppMessages } from "./readWhatsAppMessages.ts"
import type { LocalMessagesSource } from "./types.ts"

/**
 * Read recent Signal, Apple Messages and WhatsApp conversations from their local databases. On
 * the mini, the Mac-only stores come from the Mac's last export.
 */
export async function readLocalMessages(
  /** Time window for every source. */
  args: {
    /** Earliest message to include. */
    since: Date
    /** Time zone for transcript timestamps. */
    timeZone: string
  },
): Promise<LocalMessagesSource[]> {
  const signal = await readSignalMessages(args)
  if (process.platform !== "win32")
    return [signal, readAppleMessages(args), readWhatsAppMessages(args)]
  const exports = join(MORNING_BRIEFING_STATE_DIRECTORY_PATH, "mac-sources")
  return [
    signal,
    readMacMessagesArtifact("Apple Messages", join(exports, MAC_EXPORT_FILES["Apple Messages"])),
    readMacMessagesArtifact("WhatsApp", join(exports, MAC_EXPORT_FILES.WhatsApp)),
  ]
}
