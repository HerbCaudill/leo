import { homedir } from "node:os"
import { join } from "node:path"

export { ASANA_TOKEN_PATH } from "../morning-briefing/constants.ts"

/** Directory storing Leo's local mirror state, lock, and description journals. */
export const ASANA_MIRROR_STATE_DIR = join(homedir(), ".local/state/leo")

/** Persisted Asana-to-Tasks mirror sync state. */
export const ASANA_MIRROR_STATE_PATH = join(ASANA_MIRROR_STATE_DIR, "asana-mirror.json")

/** Exclusive lock preventing concurrent mirror runs. */
export const ASANA_MIRROR_LOCK_PATH = join(ASANA_MIRROR_STATE_DIR, "asana-mirror.lock")

/** Description journal directory for initial mirrored task notes. */
export const ASANA_MIRROR_DESCRIPTIONS_PATH = join(
  ASANA_MIRROR_STATE_DIR,
  "asana-mirror-descriptions",
)

/** IANA time zone used for local date comparisons and Tasks requests. */
export const TASKS_TIMEZONE = "Europe/Madrid"
