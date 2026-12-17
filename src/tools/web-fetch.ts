import type { Tool, ToolResult } from "./registry.js";

const TIMEOUT_MS = 30_000;
// Stop reading after this many bytes so a huge page can't flood the context.
const MAX_BYTES = 100 * 1024;

export class WebFetchTool implements Tool {
  readonly definition = {
    name: "web_fetch",
    description:
      "Fetch a URL over HTTP(S) and return the response body as text (HTML is returned raw).",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "The http:// or https:// URL to fetch." },
      },
    },
    required: ["url"],
  };

  async execute(input: { url: string }): ToolResult {
    const url = new URL(input.url); // throws on a malformed URL
    if (url.protocol !== "http:" && url.protocol !== "https:")
      return [`unsupported protocol: ${url.protocol}`, true];

    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError")
        return [`timed out after ${TIMEOUT_MS / 1000}s`, true];
      // fetch's own message is just "fetch failed"; the reason is in `cause`.
      const cause = err instanceof Error && err.cause instanceof Error ? `: ${err.cause.message}` : "";
      return [`fetch failed${cause}`, true];
    }

    const type = res.headers.get("content-type") ?? "";
    if (type && !/^text\/|json|xml|javascript/i.test(type)) {
      await res.body?.cancel();
      return [`not a text response (content-type: ${type})`, true];
    }

    const body = await readCapped(res);
    if (!res.ok) return [`HTTP ${res.status} ${res.statusText}\n${body}`, true];
    return [body, false];
  }
}

// Reads at most MAX_BYTES of the body, then cancels the rest of the download.
async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  const truncated = size >= MAX_BYTES;
  if (truncated) await reader.cancel();
  const text = new TextDecoder().decode(Buffer.concat(chunks).subarray(0, MAX_BYTES));
  return truncated ? `${text}\n[truncated at ${MAX_BYTES / 1024} KB]` : text;
}
