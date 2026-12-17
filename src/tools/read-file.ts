import { readFile } from "node:fs/promises";
import type { Tool, ToolResult } from "./registry.js";

export class ReadFileTool implements Tool {
  readonly definition = {
    name: "read_file",
    description: "Read the contents of a file at the given path.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Filesystem path to read." },
      },
    },
    required: ["path"],
  };

  async execute(input: { path: string }): ToolResult {
    const { path } = input;
    return [await readFile(path, "utf8"), false];
  }
}
