import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { runT3 } from "../heartbeat/runT3.ts"
import { acquireMorningBriefingRunLock } from "../morning-briefing/runLock.ts"
import { STATE_DIRECTORY_PATH } from "./constants.ts"
import { readChat } from "./readChat.ts"
import { MacUnreachableError } from "./runOnMac.ts"
import { saveDelivery } from "./saveDelivery.ts"
import { selectDelivery } from "./selectDelivery.ts"
import type { Watch } from "./types.ts"

/*
 * One look at the watched WhatsApp chats. No model is involved: only new messages wake a T3 thread.
 *
 * `--check` prints what it would deliver, by count, and sends nothing.
 */

/** Look once at every watched chat. */
async function main(): Promise<void> {
  mkdirSync(STATE_DIRECTORY_PATH, { recursive: true })
  const release = acquireMorningBriefingRunLock(join(STATE_DIRECTORY_PATH, "watch.lock"))
  try {
    for (const watch of readJson<Watch[]>("watches.json", [])) await look(watch)
  } finally {
    release()
  }
}

/** Hand over one chat's new messages, if there are any. */
async function look(watch: Watch): Promise<void> {
  const delivered = readJson<Delivered>("delivered.json", {})
  const recent = await readChat(watch.chat)
  const messages = selectDelivery(recent, delivered[watch.chat] ?? [], Date.now())
  if (process.argv.includes("--check")) {
    return log(`${watch.chat}: ${recent.length} recent, ${messages.length} to deliver`)
  }
  if (messages.length === 0) return

  const path = await saveDelivery(messages, watch.folder)
  const prompt = readFileSync(join(import.meta.dirname, "wake.prompt.md"), "utf8")
    .replace("{{chat}}", () => watch.chat)
    .replace("{{path}}", () => path)
    .replace("{{purpose}}", () => watch.purpose)
  await runT3(["thread", "send", watch.threadId, "-", "--json", "--log-level", "error"], prompt)

  // Saved only once it's delivered, so a T3 stall means a retry on the next look.
  const recentIds = recent.map(({ id }) => id)
  const known = [...(delivered[watch.chat] ?? []), ...messages.map(({ id }) => id)]
  writeJson("delivered.json", {
    ...delivered,
    [watch.chat]: known.filter(id => recentIds.includes(id)),
  })
  log(`${watch.chat}: delivered ${messages.length} to ${watch.threadId}`)
}

/** Read one of the watcher's own files. */
function readJson<T>(name: string, fallback: T): T {
  const path = join(STATE_DIRECTORY_PATH, name)
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback
}

/** Save it whole, so a killed look can't leave half a file. */
function writeJson(name: string, value: unknown): void {
  const path = join(STATE_DIRECTORY_PATH, name)
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value)}\n`)
  renameSync(`${path}.tmp`, path)
}

/** Print a line with the time. */
function log(message: string): void {
  console.log(`${new Date().toISOString()} ${message}`)
}

/** IDs already handed over, by chat. */
type Delivered = Record<string, number[]>

// Task Scheduler won't start another look while one hangs.
setTimeout(() => {
  log("gave up after 5 minutes")
  process.exit(1)
}, 5 * 60_000).unref()

main().catch(error => {
  // A sleeping Mac is normal, and its messages will still be there when it wakes.
  if (error instanceof MacUnreachableError) return log("the Mac is unreachable")
  log(`look failed: ${error}`)
  process.exitCode = 1
})
