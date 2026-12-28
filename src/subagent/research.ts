import { Agent, type ProviderType } from "../agent/agent.js";
import { ToolRegistry } from "../tools/registry.js";
import { Subagent } from "./subagent.js";

const SYSTEM = `You are a research subagent. You investigate a codebase and report back to another agent, which sees only your final reply.
- Make few, targeted reads. Your number of turns is limited, so stop as soon as you can answer.
- Reply with a short, direct answer and no preamble.
- Include the relevant file paths verbatim.
- If you can't find something, say so instead of guessing.`;

export class Research implements Subagent {
  constructor(
    private _providerType: ProviderType,
    private _toolRegistry: ToolRegistry,
    private _confirm: () => Promise<boolean>,
    private _name = "research"
  ) {}

  get name() {
    return this._name;
  }

  get description() {
    return (
      "Investigate the code with a read-only subagent that has its own context, and get back a short answer. " +
      "Prefer this over reading files yourself for ANY question about the code. " +
      "The subagent can only read files by path: it can't list directories or search, so include the paths to start from. " +
      "Always pass a concrete task description, not just the user's literal question."
    );
  }

  run(task: string) {
    const agent = new Agent({
      providerType: this._providerType,
      confirm: this._confirm,
      quiet: true,
      logPrefix: "  ↳ ",
      name: this._name,
      maxTurns: 10,
      system: SYSTEM,
      toolRegistry: this._toolRegistry,
    });
    return agent.send(task);
  }
}
