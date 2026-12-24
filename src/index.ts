import * as readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import { Agent } from "./agent/agent.js";
import { runCommand } from "./commands/commands.js";
import type { Interface } from "node:readline";
import { Research } from "./subagent/research.js";
import { DelegateTool } from "./tools/delegate.js";
import { defaultRegistry } from "./tools/index.js";
import { CodeReview } from "./subagent/code-review.js";

const SYSTEM = `You are a coding assistant running in a terminal. Use the tools you are given. Be concise.

For READ-ONLY INVESTIGATION (how something works, where something is defined, what a file does) you SHOULD call delegate_research instead of reading files yourself. Prefer delegating even when you think one or two reads would do it. Read files directly only when you are about to edit them.

For CODE REVIEW (the user asks for a review, or you just made a non-trivial change) you SHOULD call delegate_code_review instead of reviewing the code yourself.`;

// REPL loop: Read-Eval-Print-Loop
const rl = readline.createInterface({ input, output, prompt: "> " });
const confirm = (): Promise<boolean> =>
  new Promise((resolve) => {
    rl.question("Allow? [y/N] ", (answer) => {
      resolve(/^y(es)?$/i.test(answer.trim()));
    });
  });

// Subagents are registered here, not in tools/index.ts: they depend on Agent,
// which itself imports the default registry. Without a confirm they
// run their tools without asking, so then only give them read-only ones.
defaultRegistry.register(
  new DelegateTool(new Research("claude", defaultRegistry.subset("read_file")))
);
defaultRegistry.register(
  new DelegateTool(
    new CodeReview(
      "claude",
      defaultRegistry.subset("read_file", "bash"),
      confirm
    )
  )
);

const agent = new Agent({
  providerType: "claude",
  confirm,
  system: SYSTEM,
  maxTurns: 50,
});
rl.prompt();
for await (const line of rl) {
  const userInput = line.trim();
  if (userInput === "") {
    rl.prompt();
    continue;
  }
  if (line.startsWith("/")) {
    await runCommand(agent, userInput);
    rl.prompt();
    continue;
  }

  // Keep the REPL (and the conversation) alive on API errors or max turns.
  try {
    await agent.send(userInput);
  } catch (err) {
    console.log(`error: ${err instanceof Error ? err.message : err}`);
  }

  rl.prompt();
}
