import { Message } from "../providers/provider.js";

export interface Compactor {
  compact: (messages: Message[]) => Promise<Message[]>;
}

// The split should always happen before an user message to prevent having a conversation
// with tool_use and not tool_result which breaks the agent. Returns 0 if no safe boundary,
// which means do nothing
export function safeSplitPoint(messages: Message[], desired: number): number {
  if (desired <= 0) return 0;
  if (desired >= messages.length) return messages.length;
  for (let i = desired; i > 0; i--) {
    const m = messages[i];
    if (m.role === "user" && !m.content.some((b) => b.type === "toolResult"))
      return i;
  }
  return 0;
}
