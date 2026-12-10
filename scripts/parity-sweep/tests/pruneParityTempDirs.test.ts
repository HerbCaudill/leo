import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test } from "vitest"

import { pruneParityTempDirs } from "../pruneParityTempDirs.ts"

const createdRoots: string[] = []

const makeTempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), "leo-prune-parity-test-"))
  createdRoots.push(root)
  return root
}

const setMtime = (path: string, timeMs: number) => {
  const date = new Date(timeMs)
  utimesSync(path, date, date)
}

afterEach(() => {
  for (const root of createdRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe("pruneParityTempDirs", () => {
  test("removes parity temp directories older than maxAgeMs and keeps recent or unrelated ones", () => {
    const root = makeTempRoot()
    const now = new Date("2026-12-08T12:00:00Z")
    const oldMs = now.getTime() - 25 * 60 * 60 * 1000
    const recentMs = now.getTime() - 2 * 60 * 60 * 1000

    const oldParity = join(root, "parity-aBWE0s")
    const recentParity = join(root, "parity-h2FLZj")
    const unrelatedOld = join(root, "other-123456")
    const parityFile = join(root, "parity-file01")

    mkdirSync(oldParity)
    writeFileSync(join(oldParity, "trace.zip"), "old")
    setMtime(join(oldParity, "trace.zip"), oldMs)
    setMtime(oldParity, oldMs)

    mkdirSync(recentParity)
    setMtime(recentParity, recentMs)

    mkdirSync(unrelatedOld)
    setMtime(unrelatedOld, oldMs)

    writeFileSync(parityFile, "not a dir")
    setMtime(parityFile, oldMs)

    const removed = pruneParityTempDirs({ tempDir: root, now, trashDirectory: join(root, "trash") })

    expect(removed).toEqual([oldParity])
    expect(existsSync(oldParity)).toBe(false)
    expect(readdirSync(join(root, "trash"))).toHaveLength(1)
  })

  test("keeps a parity directory whose child was modified recently even if the parent folder is old", () => {
    const root = makeTempRoot()
    const now = new Date("2026-12-08T12:00:00Z")
    const oldMs = now.getTime() - 26 * 60 * 60 * 1000
    const recentMs = now.getTime() - 30 * 60 * 1000

    const activeSweep = join(root, "parity-active")
    const resultsDir = join(activeSweep, "test-results")
    mkdirSync(resultsDir, { recursive: true })
    setMtime(resultsDir, recentMs)
    setMtime(activeSweep, oldMs)

    const removed = pruneParityTempDirs({ tempDir: root, now, trashDirectory: join(root, "trash") })

    expect(removed).toEqual([])
  })
})
