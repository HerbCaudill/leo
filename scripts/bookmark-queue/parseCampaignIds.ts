/** Read the post IDs of a frozen X campaign export, one per bookmark, ignoring quoted posts. */
export function parseCampaignIds(
  /** The export's Markdown. */
  markdown: string,
): Set<string> {
  return new Set([...markdown.matchAll(BOOKMARK_LINK)].map(match => match[1]))
}

/** Each bookmark's own link line; quoted posts use a different label. */
const BOOKMARK_LINK = /^\[View on X\]\(https:\/\/x\.com\/[^/]+\/status\/(\d+)\)/gm
