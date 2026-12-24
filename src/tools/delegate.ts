import { styleText } from "node:util";
import type { ToolDef } from "../api/types.js";
import type { Subagent } from "../subagent/subagent.js";
import type { Tool, ToolResult } from "./registry.js";

// Exposes a subagent as a tool: the model hands it a task, and gets back only
// the subagent's final answer, not its intermediate steps.
export class DelegateTool implements Tool {
  readonly definition: ToolDef;

  constructor(private _subagent: Subagent) {
    this.definition = {
      name: `delegate_${_subagent.name}`,
      description: _subagent.description,
      inputSchema: {
        type: "object",
        properties: {
          task: {
            type: "string",
            description:
              "The task to delegate. Include all the context needed: the subagent can't see this conversation.",
          },
        },
      },
      required: ["task"],
    };
  }

  // Errors propagate: the registry turns them into error results.
  async execute(input: { task: string }): ToolResult {
    const { name } = this._subagent;
    console.log(styleText("dim", `↳ delegating to ${name} subagent`));
    try {
      return [await this._subagent.run(input.task), false];
    } finally {
      console.log(styleText("dim", `← ${name} subagent done`));
    }
  }
}
