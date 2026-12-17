import { writeFile } from "node:fs/promises";
import type { Tool, ToolResult } from "./registry.js";

export class WriteFileTool implements Tool {
  readonly definition = {
    name: "write_file",
    description: "Write content to a file (creating or overwriting it).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Filesystem path to write." },
        content: { type: "string", description: "The bytes to write." },
      },
    },
    required: ["path", "content"],
  };

  async execute(input: { path: string; content: string }): ToolResult {
    const { path, content } = input;
    await writeFile(path, content);
    return [`wrote ${Buffer.byteLength(content)} bytes to ${path}`, false];
  }
}
