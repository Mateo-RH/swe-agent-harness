import { BlockToolResult, BlockToolUse, Message } from "../api/types.js";
import { Provider } from "../providers/provider.js";
import { Compactor, renderTranscript } from "../compactor/compactor.js";
import { NonCompactation } from "../compactor/noncompactation.js";
import { ToolRegistry, ToolResult } from "../tools/registry.js";
import { defaultRegistry } from "../tools/index.js";
import { AntrophicProvider } from "../providers/antrophic.js";
import { MockProvider } from "../providers/mock-provider.js";

const DEFAULT_SYSTEM =
  "You are a coding assistant running in a terminal. Use the tools you are given. Be concise.";

export type ProviderType = "claude" | "mock";

export interface AgentOptions {
  providerType: ProviderType;
  confirm?: (() => Promise<boolean>) | null; // When null, tools run without asking.
  compactor?: Compactor;
  toolRegistry?: ToolRegistry;
  messages?: Message[];
  name?: string;
  quiet?: boolean; // Hides the assistant's text; tool calls are still printed.
  logPrefix?: string; // Prepended to every line the agent logs.
  verbose?: boolean;
  system?: string;
  maxTurns?: number; // Max model calls per loop(); going over it throws.
}

export class Agent {
  verbose: boolean; // When on, compact() also prints the full before/after transcripts.

  private _provider: Provider;
  private _confirm: (() => Promise<boolean>) | null;
  private _compactor: Compactor;
  private _toolRegistry: ToolRegistry;
  private _messages: Message[];
  private _name: string;
  private _quiet: boolean;
  private _logPrefix: string;
  private _maxTurns: number;

  constructor({
    providerType,
    confirm = null,
    compactor = new NonCompactation(),
    toolRegistry = defaultRegistry,
    messages = [],
    name = "",
    quiet = false,
    logPrefix = "",
    verbose = false,
    system = DEFAULT_SYSTEM,
    maxTurns = 20,
  }: AgentOptions) {
    this._provider =
      providerType === "claude"
        ? new AntrophicProvider("claude-opus-4-7", 8192, system)
        : new MockProvider();
    this._confirm = confirm;
    this._compactor = compactor;
    this._toolRegistry = toolRegistry;
    this._messages = messages;
    this._name = name;
    this._quiet = quiet;
    this._logPrefix = logPrefix;
    this._maxTurns = maxTurns;
    this.verbose = verbose;
  }

  get tools() {
    return this._toolRegistry.definitions();
  }

  get provider() {
    return this._provider;
  }

  get compactor() {
    return this._compactor;
  }

  get messages() {
    return this._messages;
  }

  clearMessages() {
    this._messages.length = 0;
  }

  send(prompt: string) {
    this.messages.push({
      role: "user",
      content: [{ type: "text", text: prompt }],
    });
    return this.loop();
  }

  // Runs one turn of the agent: keeps calling the model and executing the
  // tools it asks for until it replies without tool_use. Returns the text of
  // that last reply. Throws if that takes more than maxTurns model calls.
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
  async loop(): Promise<string> {
    for (let turn = 0; turn < this._maxTurns; turn++) {
      try {
        await this.compact();
      } catch (err) {
        this.log(
          `[${this.compactor.constructor.name}] compaction error: ${
            err instanceof Error ? err.message : err
          } (continuing without)`
        );
      }
      const resp = await this._provider.send(this._messages, this.tools);
      this._messages.push({ role: "assistant", content: resp.content });

      const toolResults: BlockToolResult[] = [];
      for (const block of resp.content) {
        switch (block.type) {
          case "text":
            if (!this._quiet) this.log(block.text);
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
      if (!resp.awaitingToolResults) {
        return resp.content
          .flatMap((block) => (block.type === "text" ? [block.text] : []))
          .join("\n");
      }

      this._messages.push({ role: "user", content: toolResults });
    }
    throw new Error(`max turns (${this._maxTurns}) reached`);
  }

  private log(text: string) {
    console.log(text.replace(/^/gm, this._logPrefix));
  }

  // Runs `compactor` (the configured one by default) over the conversation, in
  // place. Prints a one-line report when the conversation got shorter, plus
  // the full before/after transcripts when verbose is on. Errors propagate.
  async compact(
    compactor: Compactor = this._compactor
  ): Promise<{ before: number; after: number }> {
    const before = this._messages.length;
    const compacted = await compactor.compact(this._messages);
    // Every compactor either shortens the list or leaves it as it was.
    if (compacted.length === before) return { before, after: before };

    const label = compactor.constructor.name;
    this.log(
      `[${label}] compacted ${before} → ${compacted.length} messages`
    );
    if (this.verbose) {
      console.log(`--- before (${before} messages) ---`);
      console.log(renderTranscript(this._messages));
      console.log(`--- after (${compacted.length} messages) ---`);
      console.log(renderTranscript(compacted));
      console.log("---");
    }
    this._messages.length = 0;
    this._messages.push(...compacted);
    return { before, after: this._messages.length };
  }

  async executeTool({ toolName, toolInput }: BlockToolUse): ToolResult {
    this.log(`[tool] ${toolName} ${JSON.stringify(toolInput)}`);
    if (this._confirm && !(await this._confirm())) {
      return ["user denied this tool call", true];
    }
    return this._toolRegistry.execute(toolName, toolInput);
  }
}
