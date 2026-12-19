import { Message, Response, ToolDef } from "../api/types.js";
import { Provider } from "./provider.js";

export type MockCall = { messages: Message[]; tools: ToolDef[] };

// A Provider that never touches the network.
//
// - Scripted mode: pass a list of responses; each send() returns the next one,
//   in order, and throws once the script runs out (so a test notices if the
//   agent loop calls the model more often than expected).
// - Reactive mode (no script): if the last message carries tool results, it
//   replies with text summarising them; otherwise it asks to run a harmless
//   bash command. Handy for exercising the whole loop by hand in the REPL.
//
// Every call is recorded in `calls` (deep-copied, since the agent loop keeps
// mutating its messages array) so tests can assert on what was sent.
export class MockProvider implements Provider {
  readonly calls: MockCall[] = [];
  private next = 0;
  private toolUseCounter = 0;
  private _model = "mock";

  constructor(private readonly script?: Response[]) {}

  get model() {
    return this._model;
  }

  set model(model: string) {
    this._model = model;
  }

  async send(messages: Message[], tools: ToolDef[]): Promise<Response> {
    this.calls.push({ messages: structuredClone(messages), tools });

    if (this.script) {
      if (this.next >= this.script.length) {
        throw new Error(
          `MockProvider: script exhausted after ${this.script.length} response(s)`
        );
      }
      return this.script[this.next++];
    }

    return this.react(messages);
  }

  private react(messages: Message[]): Response {
    const last = messages.at(-1);
    const toolResults =
      last?.content.filter((b) => b.type === "toolResult") ?? [];

    if (toolResults.length > 0) {
      const summary = toolResults
        .map((r) => `${r.isError ? "error" : "ok"}: ${r.toolResult.trim()}`)
        .join("\n");
      return {
        content: [{ type: "text", text: `Mock got tool results:\n${summary}` }],
        awaitingToolResults: false,
      };
    }

    return {
      content: [
        { type: "text", text: "Mock: running a tool." },
        {
          type: "toolUse",
          toolUseId: `mock_tool_${++this.toolUseCounter}`,
          toolName: "bash",
          toolInput: { command: "echo hello from mock" },
        },
      ],
      awaitingToolResults: true,
    };
  }
}
