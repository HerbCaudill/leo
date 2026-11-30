import { execFile } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"

import { getManagedInvocation } from "../getManagedInvocation.ts"
import { MAILBOX_FOLDER_ID, messageFileName, type MailboxFile } from "./mailbox.ts"

const exec = promisify(execFile)

/** Run a delegated gws command and parse its JSON output. gws only reads and writes files under `cwd`. */
async function gws(args: string[], cwd?: string): Promise<unknown> {
  const invocation = getManagedInvocation("gws-delegated", args)
  const { stdout } = await exec(invocation.command, invocation.args, {
    cwd,
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
  })
  return JSON.parse(stdout)
}

/** List every file in the mailbox folder. */
export async function listMailbox(): Promise<MailboxFile[]> {
  const response = (await gws([
    "drive",
    "files",
    "list",
    "--params",
    JSON.stringify({
      q: `'${MAILBOX_FOLDER_ID}' in parents and trashed = false`,
      fields: "files(id,name)",
      pageSize: 1000,
    }),
  ])) as { files?: MailboxFile[] }
  return response.files ?? []
}

/** Read a message's text. */
export async function readMessage(file: MailboxFile): Promise<string> {
  const directory = mkdtempSync(join(tmpdir(), "leo-mailbox-"))
  try {
    await gws(
      [
        "drive",
        "files",
        "get",
        "--params",
        JSON.stringify({ fileId: file.id, alt: "media" }),
        "--output",
        "message.md",
      ],
      directory,
    )
    return readFileSync(join(directory, "message.md"), "utf8")
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

/** Put a new message from Leo in the mailbox and return its file name. */
export async function sendMessage(args: {
  /** Recipient agent's name, such as `lynne`. */
  to: string
  /** Short subject. */
  subject: string
  /** Markdown body. */
  body: string
}): Promise<string> {
  const name = messageFileName({ to: args.to, subject: args.subject, now: new Date() })
  const directory = mkdtempSync(join(tmpdir(), "leo-mailbox-"))
  try {
    writeFileSync(join(directory, "message.md"), args.body)
    await gws(
      [
        "drive",
        "files",
        "create",
        "--json",
        JSON.stringify({ name, parents: [MAILBOX_FOLDER_ID], mimeType: "text/markdown" }),
        "--upload",
        "message.md",
        "--upload-content-type",
        "text/markdown",
        "--params",
        JSON.stringify({ fields: "id,name" }),
      ],
      directory,
    )
    return name
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}
