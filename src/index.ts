import * as readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import { Agent } from "./agent/agent.js";
import { AntrophicProvider } from "./providers/antrophic.js";
import { SlidingWindow } from "./compactor/sliding-window.js";
import { Summarize } from "./compactor/summarize.js";
import { LoggingCompactor } from "./compactor/logging.js";
import { runCommand } from "./commands/commands.js";

// REPL loop: Read-Eval-Print-Loop
const rl = readline.createInterface({ input, output, prompt: "> " });
const provider = new AntrophicProvider(
  "claude-opus-4-7",
  8192,
  "You are a coding assistant running in a terminal. Use the tools you are given. Be concise."
);
// const provider = new MockProvider();
// const compactor = new SlidingWindow(6);
// const compactor = new LoggingCompactor(new Summarize(provider, 0, 6));
// const agent = new Agent(provider, rl, compactor);
const agent = new Agent(provider, rl);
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

  agent.messages.push({
    role: "user",
    content: [{ type: "text", text: userInput }],
  });
  await agent.agentLoop();

  rl.prompt();
}
