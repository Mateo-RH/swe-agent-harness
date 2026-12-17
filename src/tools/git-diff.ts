import { ExecException, execFile } from "node:child_process";
import type { Tool, ToolResult } from "./registry.js";

export class GitDiffTool implements Tool {
  readonly definition = {
    name: "git_diff",
    description: "Show uncommitted changes in the current repo.",
    inputSchema: {
      type: "object",
      properties: {},
    },
    required: [],
  };

  execute(): ToolResult {
    return new Promise((resolve) => {
      execFile(
        "git",
        ["diff"],
        { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
        (err: ExecException | null, stdout: string, stderr: string) => {
          if (err)
            return resolve([`${stdout}${stderr}\n[error: ${err.message}]`, true]);
          resolve([stdout || "(no uncommitted changes)", false]);
        }
      );
    });
  }
}
