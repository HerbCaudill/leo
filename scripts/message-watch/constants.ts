import { homedir } from "node:os"
import { join } from "node:path"

/** The watcher's private configuration, memory and log. */
export const STATE_DIRECTORY_PATH = join(homedir(), ".local/state/leo/message-watch")

/** WhatsApp Desktop's container on the Mac, relative to the home directory. */
export const WHATSAPP_DIRECTORY = "Library/Group Containers/group.net.whatsapp.WhatsApp.shared"

/** How far back to look, so messages still arrive after the Mac has been asleep for a while. */
export const LOOKBACK_DAYS = 14
