import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, test } from "vitest"

import { emptyTrash, moveToTrash } from "../trash.ts"

const createdRoots: string[] = []

const makeTempRoot = () => {
  const root = mkdtempSync(join(tmpdir(), "leo-trash-test-"))
  createdRoots.push(root)
  return root
}

afterEach(() => {
  for (const root of createdRoots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe("moveToTrash", () => {
  test("moves a directory into the trash at once and returns its new path", () => {
    const root = makeTempRoot()
    const trash = join(root, "trash")
    const worktree = join(root, "worktree")
    mkdirSync(join(worktree, "node_modules"), { recursive: true })
    writeFileSync(join(worktree, "node_modules", "file.js"), "x")

    const trashedPath = moveToTrash(worktree, trash)

    expect(existsSync(worktree)).toBe(false)
    expect(trashedPath && existsSync(join(trashedPath, "node_modules", "file.js"))).toBe(true)
  })

  test("returns null when the directory can't be moved", () => {
    const root = makeTempRoot()

    expect(moveToTrash(join(root, "missing"), join(root, "trash"))).toBeNull()
  })
})

describe("emptyTrash", () => {
  test("deletes everything in the trash", () => {
    const root = makeTempRoot()
    const trash = join(root, "trash")
    mkdirSync(join(trash, "a", "deep"), { recursive: true })
    writeFileSync(join(trash, "a", "deep", "file"), "x")
    mkdirSync(join(trash, "b"))

    emptyTrash(trash)

    expect(readdirSync(trash)).toEqual([])
  })

  test("leaves the trash alone while another live emptier holds the lock", () => {
    const root = makeTempRoot()
    const trash = join(root, "trash")
    mkdirSync(join(trash, "a"), { recursive: true })
    writeFileSync(`${trash}.lock`, String(process.pid))

    emptyTrash(trash)

    expect(readdirSync(trash)).toEqual(["a"])
  })
})
