import { spawn } from "node:child_process"

/** Run a command on the Mac over SSH and answer its raw output. */
export function runOnMac(
  /** Shell command for the Mac. */
  command: string,
  /** Text for the command's stdin, which avoids quoting it for two shells. */
  input = "",
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", "mac", command], {
      windowsHide: true,
    })
    const output: Buffer[] = []
    const errorOutput: Buffer[] = []
    child.stdout.on("data", chunk => output.push(chunk))
    child.stderr.on("data", chunk => errorOutput.push(chunk))
    child.on("error", reject)
    child.on("close", code => {
      if (code === 0) return resolve(Buffer.concat(output))
      const detail = Buffer.concat(errorOutput).toString("utf8").trim().slice(0, 300)
      reject(code === SSH_FAILED ? new MacUnreachableError(detail) : new Error(detail))
    })
    child.stdin.end(input)
  })
}

/** The Mac didn't answer, usually because it's asleep. */
export class MacUnreachableError extends Error {}

/** SSH's own exit code, as opposed to the remote command's. */
const SSH_FAILED = 255
