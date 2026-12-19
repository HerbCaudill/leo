import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { VAULT_PATH } from "../inbox/constants.ts"
import { fetchBlueskyBookmarks } from "../inbox/fetchBlueskyBookmarks.ts"
import { fetchXBookmarks } from "../inbox/fetchXBookmarks.ts"
import { buildPlatformQueue } from "./buildPlatformQueue.ts"
import { parseCampaignIds } from "./parseCampaignIds.ts"
import { parseReviewLog } from "./parseReviewLog.ts"
import type { LiveBookmark, LogEntry, Platform, PlatformQueue } from "./types.ts"

/** Print each platform's review queue as JSON; fail only when neither queue can be determined. */
async function main(): Promise<void> {
  const [xLive, blueskyLive, xLog, blueskyLog, campaign] = await Promise.allSettled([
    fetchXBookmarks().then(readXLive),
    fetchBlueskyBookmarks().then(readBlueskyLive),
    readLog("x"),
    readLog("bluesky"),
    readFile(CAMPAIGN_PATH, "utf8").then(parseCampaignIds),
  ])
  const xGaps = gapsFor({ "Live X bookmarks": xLive, "X review log": xLog })
  const campaignIds = campaign.status === "fulfilled" ? campaign.value : undefined
  if (!campaignIds)
    xGaps.push(
      `October 25 campaign source unreadable, so its posts aren't excluded: ${reason(campaign)}`,
    )
  else if (campaignIds.size !== CAMPAIGN_SIZE)
    xGaps.push(`October 25 campaign source lists ${campaignIds.size} posts, not ${CAMPAIGN_SIZE}`)

  const queues: Record<Platform, PlatformQueue> = {
    x: buildPlatformQueue({
      live: valueOf(xLive),
      entries: valueOf(xLog)?.entries ?? null,
      excluded: campaignIds,
      gaps: xGaps,
      warnings: valueOf(xLog)?.warnings ?? [],
    }),
    bluesky: buildPlatformQueue({
      live: valueOf(blueskyLive),
      entries: valueOf(blueskyLog)?.entries ?? null,
      gaps: gapsFor({ "Live Bluesky bookmarks": blueskyLive, "Bluesky review log": blueskyLog }),
      warnings: valueOf(blueskyLog)?.warnings ?? [],
    }),
  }
  console.log(JSON.stringify(queues, null, 2))
  if (Object.values(queues).every(({ undecided }) => undecided === null)) process.exitCode = 1
}

/** Read and parse a platform's review log; a log that doesn't exist yet holds no decisions. */
async function readLog(
  /** Platform whose log to read. */
  platform: Platform,
): Promise<{ entries: LogEntry[]; warnings: string[] }> {
  const path = join(VAULT_PATH, "documents", LOG_FILES[platform])
  const markdown = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return ""
    throw error
  })
  return parseReviewLog(markdown, platform)
}

/** Live X bookmarks with their authors. */
function readXLive(
  /** Fetched bookmarks with author expansions. */
  bookmarks: Awaited<ReturnType<typeof fetchXBookmarks>>,
): LiveBookmark[] {
  const users = new Map(bookmarks.includes?.users?.map(user => [user.id, user]))
  return bookmarks.data.map(({ id, author_id }) => {
    const user = author_id ? users.get(author_id) : undefined
    return {
      id,
      author: user ? `${user.name} (@${user.username})` : "unknown",
      link: `https://x.com/${user?.username ?? "i"}/status/${id}`,
    }
  })
}

/** Live Bluesky bookmarks with their authors. */
function readBlueskyLive(
  /** Fetched bookmarks. */
  {
    bookmarks,
  }: Awaited<ReturnType<typeof fetchBlueskyBookmarks>>,
): LiveBookmark[] {
  return bookmarks.map(({ item: { uri, author } }) => {
    const [, did, , rkey] = uri.replace("at://", "").match(/^([^/]+)\/([^/]+)\/(.+)$/) ?? []
    return {
      id: uri,
      author: author.displayName
        ? `${author.displayName} (@${author.handle})`
        : `@${author.handle}`,
      link: `https://bsky.app/profile/${did}/post/${rkey}`,
    }
  })
}

/** Describe each source that couldn't be read. */
function gapsFor(
  /** Sources by name. */
  sources: Record<string, PromiseSettledResult<unknown>>,
): string[] {
  return Object.entries(sources)
    .filter(([, result]) => result.status === "rejected")
    .map(([name, result]) => `${name} unreadable: ${reason(result)}`)
}

/** The settled value, or null for a failure. */
function valueOf<T>(
  /** A settled read. */
  result: PromiseSettledResult<T>,
): T | null {
  return result.status === "fulfilled" ? result.value : null
}

/** The failure message of a rejected read. */
function reason(
  /** A settled read. */
  result: PromiseSettledResult<unknown>,
): string {
  if (result.status === "fulfilled") return ""
  return result.reason instanceof Error ? result.reason.message : String(result.reason)
}

/** Review logs in the vault's documents folder. */
const LOG_FILES: Record<Platform, string> = {
  x: "X bookmark review.md",
  bluesky: "Bluesky bookmark review.md",
}
/** The completed October 25, 2026 X campaign, whose posts stay out of later reviews. */
const CAMPAIGN_PATH = join(homedir(), "setup/bookmarks-review-2026-10-25.md")
/** Number of posts frozen in that campaign. */
const CAMPAIGN_SIZE = 145

await main().catch(error => {
  console.error(String(error))
  process.exitCode = 1
})
