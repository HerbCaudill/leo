/** A bookmark platform with its own live list and review log. */
export type Platform = "x" | "bluesky"

/** One live bookmark, identified by X post ID or Bluesky AT URI. */
export type LiveBookmark = {
  /** X post ID or Bluesky AT URI. */
  id: string
  /** Display name and handle. */
  author: string
  /** Link to the post. */
  link: string
}

/** The latest state a review log records for one bookmark. */
export type LogEntry = {
  /** X post ID or Bluesky AT URI. */
  id: string
  /** The log entry's heading, without its `###`. */
  entry: string
  /** The `##` review section holding the entry. */
  section: string
  /** Whether Herb decided the bookmark or deferred it. */
  status: "decided" | "deferred"
  /** Herb decided to keep the bookmark, so its presence is expected. */
  kept: boolean
  /** An approved removal has not been verified. */
  removalPending: boolean
  /** An agreed capture, such as a Matter save, has not been verified. */
  capturePending: boolean
}

/** A logged bookmark that still needs work, with whether it is still live. */
export type FollowUp = {
  /** X post ID or Bluesky AT URI. */
  id: string
  /** The log entry's heading. */
  entry: string
  /** The `##` review section holding the entry. */
  section: string
  /** Whether the live list holds it; null when the live list is unreadable. */
  live: boolean | null
}

/** Everything a review needs to know about one platform. */
export type PlatformQueue = {
  /** Number of live bookmarks; null when the live list is unreadable. */
  liveCount: number | null
  /** Live bookmarks with no decision, in live-list order; null when the live list or log is unreadable. */
  undecided: LiveBookmark[] | null
  /** Bookmarks Herb deferred. */
  deferred: FollowUp[]
  /** Decided bookmarks whose agreed capture is unverified. */
  pendingCaptures: FollowUp[]
  /** Decided bookmarks still live, or logged as pending removal. */
  outstandingRemovals: FollowUp[]
  /** Sources that couldn't be read. */
  gaps: string[]
  /** Log entries that couldn't be keyed to a bookmark. */
  warnings: string[]
}
