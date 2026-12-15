import { spawnSync } from "node:child_process";
import {
  BlockToolResult,
  BlockToolUse,
  Message,
  Provider,
  Tool,
} from "./providers/provider.js";
import { readFileSync, writeFileSync } from "node:fs";
import type { Interface } from "node:readline";
import { Compactor, renderTranscript } from "./compactor/compactor.js";
import { NonCompactation } from "./compactor/noncompactation.js";

export class Agent {
  private _provider: Provider;
  private _tools: Tool[];
  private rl: Interface;
  private _compactor: Compactor;
  // When on, compact() also prints the full before/after transcripts.
  verbose = false;

  constructor(provider: Provider, rl: Interface, compactor?: Compactor) {
    this.rl = rl;
    this._compactor = compactor ?? new NonCompactation();
    this._provider = provider;

    this._tools = [
      {
        name: "bash",
        description:
          "Run a shell command and return its combined stdout/stderr.",
        inputSchema: {
          type: "object",
          properties: {
            command: { type: "string", description: "The command to run." },
          },
        },
        required: ["command"],
      },
      {
        name: "read_file",
        description: "Read the contents of a file at the given path.",
        inputSchema: {
          type: "object",
          properties: {
            path: { type: "string", description: "Filesystem path to read." },
          },
        },
        required: ["path"],
      },
      {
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
      },
    ];
  }

  get tools() {
    return this._tools;
  }

  get provider() {
    return this._provider;
  }

  get compactor() {
    return this._compactor;
  }

  // Runs `compactor` (the configured one by default) over `messages`, in
  // place. Prints a one-line report when the conversation got shorter, plus
  // the full before/after transcripts when verbose is on. Errors propagate.
  async compact(
    messages: Message[],
    compactor: Compactor = this._compactor
  ): Promise<{ before: number; after: number }> {
    const before = messages.length;
    const compacted = await compactor.compact(messages);
    // Every compactor either shortens the list or leaves it as it was.
    if (compacted.length === before) return { before, after: before };

    const label = compactor.constructor.name;
    console.log(`[${label}] compacted ${before} → ${compacted.length} messages`);
    if (this.verbose) {
      console.log(`--- before (${before} messages) ---`);
      console.log(renderTranscript(messages));
      console.log(`--- after (${compacted.length} messages) ---`);
      console.log(renderTranscript(compacted));
      console.log("---");
    }
    messages.length = 0;
    messages.push(...compacted);
    return { before, after: messages.length };
  }

  // Runs one turn of the agent: keeps calling the model and executing the
  // tools it asks for until it replies without tool_use.
  //
  //   [your input]
  //       │
  //       ▼
  //   [append to messages]
  //       │
  //       ▼
  //   [call model]
  //       │
  //       ▼
  //   [has tool_use?] ──no──► [print text, return to REPL]
  //       │
  //      yes
  //       │
  //       ▼
  //   [execute each tool]
  //       │
  //       ▼
  //   [append tool_results]
  //       │
  //       ▼
  //   (loop back to "call model")
  async agentLoop(messages: Message[]): Promise<void> {
    while (true) {
      try {
        await this.compact(messages);
      } catch (err) {
        console.log(
          `[${this.compactor.constructor.name}] compaction error: ${
            err instanceof Error ? err.message : err
          } (continuing without)`
        );
      }
      const resp = await this._provider.send(messages, this._tools);
      messages.push({ role: "assistant", content: resp.content });

      const toolResults: BlockToolResult[] = [];
      for (const block of resp.content) {
        switch (block.type) {
          case "text":
            console.log(block.text);
            break;
          case "toolUse": {
            //Alternatively, we could use the confirm per tool
            const [toolResult, isError] = await this.executeTool(block);

            toolResults.push({
              type: "toolResult",
              toolUseId: block.toolUseId,
              toolResult: toolResult,
              isError: isError,
            });
            break;
          }
          default:
            break;
        }
      }

      // Only a tool_use stop means the model is waiting on us to continue.
      // Anything else (end_turn, max_tokens, refusal, ...) ends the turn:
      // the model has finished, or calling it again wouldn't help.
      // Looping anyway would send an empty user message.
      if (!resp.awaitingToolResults) return;

      messages.push({ role: "user", content: toolResults });
    }
  }

  async executeTool({
    toolName,
    toolInput,
  }: BlockToolUse): Promise<[string, boolean]> {
    //Alternatively, we could use the confirm per tool
    if (!(await this.confirm())) return ["user denied this tool call", true];

    console.log(`[tool] ${toolName} ${JSON.stringify(toolInput)}\n`);
    try {
      switch (toolName) {
        case "bash": {
          const { command } = toolInput as { command: string };
          const res = spawnSync("sh", ["-c", `exec 2>&1\n${command}`], {
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
            maxBuffer: 10 * 1024 * 1024,
          });
          const out = res.stdout ?? "";
          if (res.error)
            return [`${out}\n[exit error: ${res.error.message}]`, true];
          if (res.signal)
            return [`${out}\n[exit error: signal ${res.signal}]`, true];
          if (res.status !== 0)
            return [`${out}\n[exit error: exit status ${res.status}]`, true];
          return [out, false];
        }
        case "read_file": {
          const { path } = toolInput as { path: string };
          return [readFileSync(path, "utf8"), false];
        }
        case "write_file": {
          const { path, content } = toolInput as {
            path: string;
            content: string;
          };
          writeFileSync(path, content);
          return [
            `wrote ${Buffer.byteLength(content)} bytes to ${path}`,
            false,
          ];
        }
        default:
          return [`unknown tool: ${toolName}`, true];
      }
    } catch (err) {
      return [
        `error: ${err instanceof Error ? err.message : String(err)}`,
        true,
      ];
    }
  }

  private confirm(): Promise<boolean> {
    return new Promise((resolve) => {
      this.rl.question("Allow? [y/N] ", (answer) => {
        resolve(/^y(es)?$/i.test(answer.trim()));
      });
    });
  }
}
