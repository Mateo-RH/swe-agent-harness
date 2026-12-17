import {
  BlockToolResult,
  BlockToolUse,
  Message,
  Provider,
} from "./providers/provider.js";
import type { Interface } from "node:readline";
import { Compactor, renderTranscript } from "./compactor/compactor.js";
import { NonCompactation } from "./compactor/noncompactation.js";
import { ToolRegistry, ToolResult } from "./tools/registry.js";
import { defaultRegistry } from "./tools/index.js";

export class Agent {
  verbose = false; // When on, compact() also prints the full before/after transcripts.

  constructor(
    private _provider: Provider,
    private rl: Interface,
    private _compactor: Compactor = new NonCompactation(),
    private _toolRegistry: ToolRegistry = defaultRegistry
  ) {}

  get tools() {
    return this._toolRegistry.definitions();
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
    console.log(
      `[${label}] compacted ${before} → ${compacted.length} messages`
    );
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
      const resp = await this._provider.send(messages, this.tools);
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

  async executeTool({ toolName, toolInput }: BlockToolUse): ToolResult {
    console.log(`[tool] ${toolName} ${JSON.stringify(toolInput)}`);
    if (!(await this.confirm())) return ["user denied this tool call", true];
    return this._toolRegistry.execute(toolName, toolInput);
  }

  private confirm(): Promise<boolean> {
    return new Promise((resolve) => {
      this.rl.question("Allow? [y/N] ", (answer) => {
        resolve(/^y(es)?$/i.test(answer.trim()));
      });
    });
  }
}
