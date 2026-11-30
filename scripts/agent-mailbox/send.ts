import { readFileSync } from "node:fs"
import { parseArgs } from "node:util"

import { sendMessage } from "./drive.ts"

/** Send a message to another agent: `send.ts --to lynne --subject "Calvin apostille"`, body on stdin. */
const { values } = parseArgs({
  options: { to: { type: "string" }, subject: { type: "string" } },
})
if (!values.to || !values.subject) {
  console.error('Usage: send.ts --to <agent> --subject "<subject>" < body.md')
  process.exit(2)
}
const body = readFileSync(0, "utf8")
if (!body.trim()) {
  console.error("The message body on stdin is empty.")
  process.exit(2)
}
console.log(await sendMessage({ to: values.to, subject: values.subject, body }))
