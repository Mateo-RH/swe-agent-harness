import { ToolDef } from "../api/types.js";

export type ToolResult = Promise<[string, boolean]>; // [output, isError]

export interface Tool {
  readonly definition: ToolDef;
  execute(input: Record<string, any>): ToolResult;
}

export class ToolRegistry {
  private tools = new Map<string, Tool>();

  register(tool: Tool) {
    const { name } = tool.definition;
    const existing = this.tools.get(name);
    if (existing)
      throw new Error(
        `duplicate tool name "${name}": ${tool.constructor.name} clashes with ${existing.constructor.name}`
      );
    this.tools.set(name, tool);
  }

  // A new registry with only the named tools, e.g. to give a subagent fewer
  // tools than its parent. Throws on unknown names, so typos don't go unnoticed.
  subset(...names: string[]): ToolRegistry {
    const subset = new ToolRegistry();
    for (const name of names) {
      const tool = this.tools.get(name);
      if (!tool) throw new Error(`unknown tool: ${name}`);
      subset.register(tool);
    }
    return subset;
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
