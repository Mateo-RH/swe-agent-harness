import { Model } from "@anthropic-ai/sdk/resources";
import { Message, Response, ToolDef } from "../api/types.js";
import { Provider } from "./provider.js";
import Anthropic from "@anthropic-ai/sdk";

export class AntrophicProvider implements Provider {
  private _model: Model;
  private maxTokens: number;
  private systemPrompt: string;
  private client: Anthropic;
  public readonly availableModels = [
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-haiku-5-5",
  ];

  constructor(model: Model, maxTokens: number, systemPrompt: string) {
    this._model = model;
    this.maxTokens = maxTokens;
    this.systemPrompt = systemPrompt;
    this.client = new Anthropic();
  }

  get model() {
    return this._model;
  }

  set model(model: string) {
    if (this.availableModels.includes(model)) this._model = model;
  }

  async send(messages: Message[], tools: ToolDef[]): Promise<Response> {
    const resp = await this.client.messages.create({
      model: this._model,
      max_tokens: this.maxTokens,
      system: [{ type: "text", text: this.systemPrompt }],
      messages: this.toMessages(messages),
      tools: this.toTools(tools),
    });
    return {
      content: this.fromContent(resp.content),
      awaitingToolResults: resp.stop_reason === "tool_use",
    };
  }

  private fromContent(blocks: Anthropic.ContentBlock[]): Response["content"] {
    const out: Response["content"] = [];
    for (const b of blocks) {
      if (b.type === "text") {
        out.push({ type: "text", text: b.text });
      } else if (b.type === "tool_use") {
        out.push({
          type: "toolUse",
          toolUseId: b.id,
          toolName: b.name,
          toolInput: b.input as Record<string, any>,
        });
      }
    }
    return out;
  }

  private toMessages(messages: Message[]): Anthropic.MessageParam[] {
    return messages.map((m) => ({
      role: m.role,
      content: m.content.map((b): Anthropic.ContentBlockParam => {
        switch (b.type) {
          case "text":
            return { type: "text", text: b.text };
          case "toolUse":
            return {
              type: "tool_use",
              id: b.toolUseId,
              name: b.toolName,
              input: b.toolInput,
            };
          case "toolResult":
            return {
              type: "tool_result",
              tool_use_id: b.toolUseId,
              content: b.toolResult,
              is_error: b.isError,
            };
        }
      }),
    }));
  }

  private toTools(tools: ToolDef[]): Anthropic.Tool[] {
    return tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: { type: "object", ...t.inputSchema, required: t.required },
    }));
  }
}
