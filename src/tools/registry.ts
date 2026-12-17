import { ToolDef } from "../providers/provider.js";

export type ToolResult = Promise<[string, boolean]>; // [output, isError]

export interface Tool {
  readonly definition: ToolDef;
  execute(input: Record<string, any>): ToolResult;
}

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool) {
    this.tools.set(tool.definition.name, tool);
  }

  definitions() {
    return [...this.tools.values()]
      .map((t) => t.definition)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async execute(name: string, input: Record<string, any>): ToolResult {
    const tool = this.tools.get(name);
    if (!tool) return [`unknown tool: ${name}`, true];
    try {
      return await tool.execute(input);
    } catch (err) {
      return [
        `error: ${err instanceof Error ? err.message : String(err)}`,
        true,
      ];
    }
  }
}
