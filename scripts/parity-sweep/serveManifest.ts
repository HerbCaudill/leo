import { readFile } from "node:fs/promises"
import { createServer, type Server } from "node:http"

/**
 * Serve the new app's checked-in pseudonym manifest at `/pseudonym-manifest.json` on loopback.
 * Parity's legacy runtimes read it from `VibeResults.PseudonymManifestUrl` when they start, which
 * can be before any new-app server is up, so the sweep loop serves the file from its own checkout.
 * Each request reads the file again, so the manifest follows the checkout as it moves to main.
 */
export const serveManifest = ({
  file,
  port,
}: {
  /** Absolute path to the manifest JSON file. */
  file: string
  /** Loopback port to listen on; 0 picks a free one. */
  port: number
}): Promise<Server> => {
  const server = createServer(async (request, response) => {
    const contents =
      request.url === "/pseudonym-manifest.json" ? await readFile(file).catch(() => null) : null
    if (!contents) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(contents)
  })
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(port, "127.0.0.1", () => resolve(server))
  })
}
