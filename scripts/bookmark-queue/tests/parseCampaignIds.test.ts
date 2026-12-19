import { expect, test } from "vitest"
import { parseCampaignIds } from "../parseCampaignIds.ts"

test("takes each frozen bookmark's own post ID, not the posts it quotes", () => {
  const ids = parseCampaignIds(`# X bookmarks

145 bookmarks, newest first. Exported 2026-10-25.

## Vox (@Voxyz_ai) – 2026-10-22

[View on X](https://x.com/Voxyz_ai/status/2113254050170843418)

Vibecoders, add these two lines to your AGENTS.md

## Micky (@Rasmic) – 2026-10-22

[View on X](https://x.com/Rasmic/status/2113063390515995066)

I talk about https://twitter.com/Rasmic/status/2112711760356454595

> **Quoting Micky (@Rasmic)** – [link](https://x.com/Rasmic/status/2112711760356454595)
`)
  expect([...ids]).toEqual(["2113254050170843418", "2113063390515995066"])
})
