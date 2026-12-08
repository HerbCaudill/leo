import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test } from "vitest"

import { serveManifest } from "../serveManifest.ts"

const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** Start a manifest server on a free port for a file in a fresh temp directory. */
const start = async () => {
  const directory = mkdtempSync(join(tmpdir(), "leo-manifest-test-"))
  cleanups.push(() => rmSync(directory, { recursive: true, force: true }))
  const file = join(directory, "pseudonymManifest.json")
  const server = await serveManifest({ file, port: 0 })
  cleanups.push(() => new Promise<void>(resolve => server.close(() => resolve())))
  const { port } = server.address() as AddressInfo
  return { file, url: `http://127.0.0.1:${port}/pseudonym-manifest.json` }
}

describe("serveManifest", () => {
  test("serves the manifest file's current contents as JSON", async () => {
    const { file, url } = await start()
    writeFileSync(file, '[{"messageID":"a"}]')
    const first = await fetch(url)
    expect(first.status).toBe(200)
    expect(first.headers.get("content-type")).toMatch(/^application\/json/)
    expect(await first.text()).toBe('[{"messageID":"a"}]')

    writeFileSync(file, '[{"messageID":"b"}]')
    expect(await (await fetch(url)).text()).toBe('[{"messageID":"b"}]')
  })

  test("answers 404 when the file is missing or another path is requested", async () => {
    const { file, url } = await start()
    expect((await fetch(url)).status).toBe(404)
    writeFileSync(file, "[]")
    expect((await fetch(url.replace("pseudonym-manifest.json", "other.json"))).status).toBe(404)
  })
})
