import { Agent, type ProviderType } from "../agent/agent.js";
import { ToolRegistry } from "../tools/registry.js";
import { Subagent } from "./subagent.js";

const SYSTEM = `You are a code review subagent. You review code changes and report back to another agent, which sees only your final reply.
- Start from the changes: use bash for git status, git diff and git diff --staged, and read new untracked files. Then read the surrounding code you need to judge them. Your number of turns is limited.
- Use bash only to inspect. Never modify files, commit, push or install anything.
- Look for bugs, unhandled errors, security problems and broken callers. Skip style nits.
- List findings most severe first, each with the file path, what goes wrong and a suggested fix.
- Report only problems you can support from the code. If you find none, say so.`;

export class CodeReview implements Subagent {
  constructor(
    private _providerType: ProviderType,
    private _toolRegistry: ToolRegistry,
    // Required, unlike in Research: with bash, every tool call needs approval.
    private _confirm: () => Promise<boolean>,
    private _name = "code_review"
  ) {}

  get name() {
    return this._name;
  }

  get description() {
    return (
      "Review code changes with a subagent that has its own context, and get back a list of findings, most severe first. " +
      "Use this when the user asks for a review, or after making a non-trivial change. " +
      "It can read files and run shell commands, so it can find the changes with git itself. " +
      "In the task, say what to review, and what the change is meant to do and why."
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
