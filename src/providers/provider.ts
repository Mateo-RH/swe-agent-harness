import { Message, Response, ToolDef } from "../api/types.js";

export interface Provider {
  model: string;
  readonly availableModels?: string[];
  send: (messages: Message[], tools: ToolDef[]) => Promise<Response>;
}
