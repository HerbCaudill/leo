/** Read one of the JSON payloads embedded in the coverage report's HTML. */
export function parseReportData(
  /** The coverage report page. */
  html: string,
  /** Id of the script tag that carries the payload, such as `history`. */
  id: string,
): unknown {
  const match = html.match(new RegExp(`<script id="${id}"[^>]*>([\\s\\S]*?)</script>`))
  if (!match) throw new Error(`The coverage report has no ${id}`)
  return JSON.parse(match[1]!)
}
