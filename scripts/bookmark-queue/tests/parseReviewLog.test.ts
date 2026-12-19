import { expect, test } from "vitest"
import { parseReviewLog } from "../parseReviewLog.ts"

test("keys modern X decisions to the IDs in their section's queue", () => {
  const { entries } = parseReviewLog(
    `## Morning review, 2026-11-24

Live X bookmarks on 2026-11-24 with no recorded decision, in API order (2 live).

1. [Matt Pocock (@mattpocockuk)](https://x.com/mattpocockuk/status/2124797717834543167) – posted 2026-11-23 – \`2124797717834543167\` – "Vercel Board"
2. [Chris Tate (@ctatedev)](https://x.com/ctatedev/status/2124758781280002536) – posted 2026-11-23 – \`2124758781280002536\` – "Weekend project"

### 1. Matt Pocock – Vercel Board

Researched 2026-11-24: the full note text.

Decision, 2026-11-24: Herb chose Discuss. Unbookmarked; the live list re-read confirmed it absent (1 live).

### 2. Chris Tate – ui-feed.dev

Researched 2026-11-24: the post. Herb has used Vercel before.
`,
    "x",
  )
  expect(entries).toEqual([
    {
      id: "2124797717834543167",
      entry: "1. Matt Pocock – Vercel Board",
      section: "Morning review, 2026-11-24",
      status: "decided",
      kept: false,
      removalPending: false,
      capturePending: false,
    },
  ])
})

test("reads legacy dated entries, which hold the decision in one paragraph", () => {
  const { entries } = parseReviewLog(
    `## Intake review, 2026-11-04

1. rauchg – \`2117719672951095772\` – ai-cli
2. Shpigford – \`2116166108004663446\` – agency model

### 1. Guillermo Rauch – ai-cli

2026-11-04. Read the npm README. Herb chose File. Bookmark removed and verified absent (17 live).

### 2. Josh Pigford – agency model at SaaS margins

2026-11-05. Opinion post. Herb: "this does seem like one way forward. file". Created a note. Bookmark removed and verified absent (14 live).
`,
    "x",
  )
  expect(entries.map(({ id, status }) => [id, status])).toEqual([
    ["2117719672951095772", "decided"],
    ["2116166108004663446", "decided"],
  ])
})

test("counts a legacy entry's verified removal as its decision", () => {
  const { entries } = parseReviewLog(
    `## Frozen queue

27. [Simon Willison](https://bsky.app/profile/did:plc:kf/post/3mir) – \`at://did:plc:kf/app.bsky.feed.post/3mir\` – long-form piece

## Decisions

### 27. Simon Willison – Lalit Maganti

2026-11-04. Read the full essay. Herb saved it to Matter himself (verified in Matter). Bookmark removed and verified absent.
`,
    "bluesky",
  )
  expect(entries.map(({ id, status }) => [id, status])).toEqual([
    ["at://did:plc:kf/app.bsky.feed.post/3mir", "decided"],
  ])
})

test("attributes a one-item section's loose decision to its only queued post", () => {
  const { entries } = parseReviewLog(
    `## Morning review, 2026-11-20

Live X bookmarks on 2026-11-20 with no recorded decision, in API order (1 live).

1. [ashen (@ashen_one)](https://x.com/ashen_one/status/2123230920626884849) – \`2123230920626884849\` – a video

Researched 2026-11-20: downloaded the video.

Decision, 2026-11-20: Herb chose Discuss in a new session. Unbookmarked; confirmed it absent (0 live).

Morning review 2026-11-20 complete: the one item is resolved.
`,
    "x",
  )
  expect(entries.map(({ id, status }) => [id, status])).toEqual([
    ["2123230920626884849", "decided"],
  ])
})

test("does not treat a listing, research or a review summary as a decision", () => {
  const { entries } = parseReviewLog(
    `## Morning review, 2026-12-08

1. [Geoffrey Litt (@geoffreylitt)](https://x.com/geoffreylitt/status/2130032047993569623) – \`2130032047993569623\` – Interoperable Context

Note: the morning thread's request failed.

## Morning review, 2026-12-19

1. [Derek Thompson (@DKThomp)](https://x.com/DKThomp/status/2131377461447274550) – \`2131377461447274550\` – The Regret Economy
2. [Guillermo Rauch (@rauchg)](https://x.com/rauchg/status/2133635805621129381) – \`2133635805621129381\` – Vercel

### 1. Derek Thompson – The Regret Economy

Researched 2026-12-19: the post and its charts. Herb chose a similar item last week.

Morning review 2026-12-19 complete: nothing decided yet.
`,
    "x",
  )
  expect(entries).toEqual([])
})

test("records deferrals, and a later decision supersedes them", () => {
  const { entries } = parseReviewLog(
    `## Morning review, 2026-12-20

1. \`2131377461447274550\` – Derek Thompson
2. \`2133635805621129381\` – Guillermo Rauch

### 1. Derek Thompson – The Regret Economy

Deferred, 2026-12-20: Herb wants to read the report first.

### 2. Guillermo Rauch – the Shopify graph

Deferred, 2026-12-20: Herb asked to come back to it.

Decision, 2026-12-21: Herb chose Discard. Unbookmarked; confirmed it absent.
`,
    "x",
  )
  expect(entries.map(({ id, status }) => [id, status])).toEqual([
    ["2131377461447274550", "deferred"],
    ["2133635805621129381", "decided"],
  ])
})

test("tracks pending removals and captures until a later paragraph resolves them", () => {
  const { entries } = parseReviewLog(
    `## Morning review, 2026-12-20

1. \`1111111111111111111\` – one
2. \`2222222222222222222\` – two
3. \`3333333333333333333\` – three

### 1. One

Decision, 2026-12-20: Herb chose Discard. The mini was unreachable, so removal is pending.

### 2. Two

Decision, 2026-12-20: Herb chose File, to Matter. Capture pending: extraction was still processing.

### 3. Three

Decision, 2026-12-20: Herb chose File, to Matter. Capture pending: extraction was still processing. Removal pending until the capture is verified.

Follow-up, 2026-12-21: capture verified in Matter. Unbookmarked; the live list re-read confirmed it absent.
`,
    "x",
  )
  expect(
    entries.map(({ id, removalPending, capturePending }) => [id, removalPending, capturePending]),
  ).toEqual([
    ["1111111111111111111", true, false],
    ["2222222222222222222", false, true],
    ["3333333333333333333", false, false],
  ])
})

test("recognizes an explicit decision to keep the bookmark", () => {
  const { entries } = parseReviewLog(
    `## Morning review, 2026-12-20

1. \`1111111111111111111\` – one

### 1. One

Decision, 2026-12-20: Herb chose Keep; the bookmark stays until the conference dates are announced.
`,
    "x",
  )
  expect(entries[0]).toMatchObject({ status: "decided", kept: true })
})

test("maps Bluesky's global numbering across sections, including combined entries", () => {
  const { entries, warnings } = parseReviewLog(
    `## Frozen queue

1. [Mr. Joshua (@pantspants.bsky.social)](https://bsky.app/profile/did:plc:hk/post/3myst) – saved 2026-11-02 – \`at://did:plc:hk/app.bsky.feed.post/3myst\` – Spooky Pants
2. [Ethan Mollick (@emollick.bsky.social)](https://bsky.app/profile/did:plc:fl/post/3mze) – saved 2026-11-02 – \`at://did:plc:fl/app.bsky.feed.post/3mze\` – All Roads
3. [Mr. Joshua (@pantspants.bsky.social)](https://bsky.app/profile/did:plc:hk/post/3mmr) – saved 2026-10-06 – \`at://did:plc:hk/app.bsky.feed.post/3mmr\` – preorder

## Decisions

### 1 and 3. Mr. Joshua (Pants) – Spooky Pants book

2026-11-03. Herb decided to buy the signed hardcover. Removed both bookmarks; the script verified each absent.

## Morning review, 2026-12-08

35. [DC Pierson](https://bsky.app/profile/did:plc:uq/post/3n3x) – \`at://did:plc:uq/app.bsky.feed.post/3n3x\` – ruining my life

## Morning review, 2026-12-09

### 35. DC Pierson – Vintage Obscura Radio

2026-12-09. DC Pierson's post quotes Vintage Obscura Radio. Herb doesn't follow the account. Herb chose Discard. No capture. Bookmark removed and verified absent.

### 36. Unknown – missing from every queue

2026-12-09. Herb chose Discard.
`,
    "bluesky",
  )
  expect(entries.map(({ id, status }) => [id, status])).toEqual([
    ["at://did:plc:hk/app.bsky.feed.post/3myst", "decided"],
    ["at://did:plc:hk/app.bsky.feed.post/3mmr", "decided"],
    ["at://did:plc:uq/app.bsky.feed.post/3n3x", "decided"],
  ])
  expect(warnings).toEqual([
    'Entry "36. Unknown – missing from every queue" in "Morning review, 2026-12-09" has no queued ID for item 36',
  ])
})

test("ignores the X campaign's per-item sections and the queue items' nested notes", () => {
  const { entries } = parseReviewLog(
    `## 7. Toph Tucker – tinnitus treatment testimony

Reason for saving unknown. Decision pending; no task or removal approved.

### Bookmark 7 disposition – 2026-10-25

Herb chose Discard.

## Morning review, 2026-12-09

1. [deepfates](https://x.com/deepfates/status/2130189117162226143) – \`2130189117162226143\` – sticker

   Discussion outcome, 2026-12-09: Herb wanted a t-shirt. Bookmark was already removed at handoff.

2. [Wes Bos](https://x.com/wesbos/status/2130313490040778992) – \`2130313490040778992\` – Sentry
`,
    "x",
  )
  expect(entries).toEqual([])
})
