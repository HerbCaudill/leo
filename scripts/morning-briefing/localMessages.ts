#!/usr/bin/env -S node --experimental-strip-types

import { parseArgs } from "node:util"

import { getLocalTimeZone } from "./date.ts"
import { readLocalMessages } from "./readLocalMessages.ts"

/*
 * Read Signal, Apple Messages and WhatsApp from their local databases, read-only and without
 * marking anything read. With no flags, check access and print only conversation counts; run it
 * once at the Mac to approve the Keychain prompt. With `--print`, write the matching transcripts
 * as JSON for the messaging skill: `--days` sets the window (default 7), `--source` limits it to
 * one service, and `--chat` keeps conversations whose name contains the text.
 */
const { values } = parseArgs({
  options: {
    print: { type: "boolean", default: false },
    days: { type: "string" },
    source: { type: "string" },
    chat: { type: "string" },
  },
})
const days = Number(values.days ?? (values.print ? 7 : 1))
if (!(days > 0)) throw new Error("--days must be a positive number")

const sources = (
  await readLocalMessages({
    since: new Date(Date.now() - days * 24 * 60 * 60 * 1000),
    timeZone: getLocalTimeZone(),
  })
)
  .filter(source => !values.source || matches(source.source, values.source))
  .map(source => ({
    ...source,
    conversations: source.conversations.filter(
      conversation => !values.chat || matches(conversation.name, values.chat),
    ),
  }))

if (values.print) process.stdout.write(`${JSON.stringify(sources, null, 2)}\n`)
else
  for (const source of sources)
    process.stdout.write(
      source.status === "unavailable"
        ? `${source.source}: unavailable – ${source.reason}\n`
        : `${source.source}: ${source.conversations.length} conversations in the last ${days === 1 ? "day" : `${days} days`}${source.status === "stale" ? ` (stale export from ${source.exportedAt})` : ""}\n`,
    )

/** Match a name case-insensitively by substring. */
function matches(
  /** Name to test. */
  name: string,
  /** Text the name must contain. */
  query: string,
): boolean {
  return name.toLowerCase().includes(query.toLowerCase())
}
