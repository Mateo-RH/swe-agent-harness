export interface Provider {
  model: string;
  readonly availableModels?: string[];
  send: (messages: Message[], tools: ToolDef[]) => Promise<Response>;
}

export type Message = {
  role: "user" | "assistant";
  content: Array<BlockText | BlockToolUse | BlockToolResult>;
};

export type ToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, any>;
  required: string[];
};

type BlockText = {
  type: "text";
  text: string;
};

export type BlockToolUse = {
  type: "toolUse";
  toolUseId: string;
  toolName: string;
  toolInput: Record<string, any>;
};

export type BlockToolResult = {
  type: "toolResult";
  toolUseId: string;
  toolResult: string;
  isError: boolean;
};

export type Response = {
  content: Array<BlockText | BlockToolUse>;
  awaitingToolResults: boolean;
};
