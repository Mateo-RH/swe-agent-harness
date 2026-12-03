import * as readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import Anthropic from "@anthropic-ai/sdk";
import { agentLoop } from "./agent.js";

const messages: Anthropic.MessageParam[] = [];

// REPL loop: Read-Eval-Print-Loop
const rl = readline.createInterface({ input, output, prompt: "> " });
rl.prompt();
for await (const line of rl) {
  const userInput = line.trim();
  if (userInput === "") {
    rl.prompt();
    continue;
  }

  messages.push({ role: "user", content: [{ type: "text", text: userInput }] });
  await agentLoop(messages);
  console.log(JSON.stringify(messages));

  rl.prompt();
}
