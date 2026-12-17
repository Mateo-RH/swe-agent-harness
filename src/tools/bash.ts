import { ExecException, execFile } from "node:child_process";
import type { Tool, ToolResult } from "./registry.js";

// A command that runs longer than this is killed, so a hung or never-ending
// command (a dev server, `tail -f`) can't block the agent loop forever.
const TIMEOUT_MS = 120_000;

export class BashTool implements Tool {
  readonly definition = {
    name: "bash",
    description: "Run a shell command and return its combined stdout/stderr.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string", description: "The command to run." },
      },
    },
    required: ["command"],
  };

  execute(input: { command: string }): ToolResult {
    const { command } = input;
    return new Promise((resolve) => {
      const child = execFile(
        "sh",
        ["-c", `exec 2>&1\n${command}`],
        { encoding: "utf8", maxBuffer: 10 * 1024 * 1024, timeout: TIMEOUT_MS },
        (err: ExecException | null, stdout: string) => {
          const out = stdout ?? "";
          if (!err) return resolve([out, false]);
          // `killed` is only set when Node itself killed it: our timeout.
          if (err.killed)
            return resolve([
              `${out}\n[exit error: timed out after ${TIMEOUT_MS / 1000}s]`,
              true,
            ]);
          if (typeof err.code === "number")
            return resolve([
              `${out}\n[exit error: exit status ${err.code}]`,
              true,
            ]);
          if (err.signal)
            return resolve([
              `${out}\n[exit error: signal ${err.signal}]`,
              true,
            ]);
          resolve([`${out}\n[exit error: ${err.message}]`, true]);
        }
      );
      child.stdin?.end(); // stdin gets EOF instead of hanging (as stdio "ignore" did)
    });
  }
}
