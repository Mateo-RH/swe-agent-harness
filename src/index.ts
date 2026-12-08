import * as readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import {
  BlockToolResult,
  BlockToolUse,
  Message,
  Provider,
  Tool,
} from "./provider.js";
import { AntrophicProvider } from "./antrophic.js";
import { MockProvider } from "./mock-provider.js";

const messages: Message[] = [];
const systemPrompt = `You are a coding assistant running in a terminal. You have three tools:
bash, read_file, write_file. Be concise.`;
// const provider: Provider = new AntrophicProvider(
//   "claude-opus-4-7",
//   8192,
//   systemPrompt
// );
const provider: Provider = new MockProvider();

const tools: Tool[] = [
  {
    name: "bash",
    description: "Run a shell command and return its combined stdout/stderr.",
    inputSchema: {
      type: "object",
      properties: {
        command: { type: "string", description: "The command to run." },
      },
    },
    required: ["command"],
  },
  {
    name: "read_file",
    description: "Read the contents of a file at the given path.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Filesystem path to read." },
      },
    },
    required: ["path"],
  },
  {
    name: "write_file",
    description: "Write content to a file (creating or overwriting it).",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Filesystem path to write." },
        content: { type: "string", description: "The bytes to write." },
      },
    },
    required: ["path", "content"],
  },
];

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

  rl.prompt();
}

// Runs one turn of the agent: keeps calling the model and executing the
// tools it asks for until it replies without tool_use.
//
//   [your input]
//       │
//       ▼
//   [append to messages]
//       │
//       ▼
//   [call model]
//       │
//       ▼
//   [has tool_use?] ──no──► [print text, return to REPL]
//       │
//      yes
//       │
//       ▼
//   [execute each tool]
//       │
//       ▼
//   [append tool_results]
//       │
//       ▼
//   (loop back to "call model")
async function agentLoop(messages: Message[]): Promise<void> {
  while (true) {
    const resp = await provider.send(messages, tools);
    messages.push({ role: "assistant", content: resp.content });

    const toolResults: BlockToolResult[] = [];
    for (const block of resp.content) {
      switch (block.type) {
        case "text":
          console.log(block.text);
          break;
        case "toolUse": {
          const [toolResult, isError] = await executeTool(block);
          toolResults.push({
            type: "toolResult",
            toolUseId: block.toolUseId,
            toolResult: toolResult,
            isError: isError,
          });
          break;
        }
        default:
          break;
      }
    }

    // Only a tool_use stop means the model is waiting on us to continue.
    // Anything else (end_turn, max_tokens, refusal, ...) ends the turn:
    // the model has finished, or calling it again wouldn't help.
    // Looping anyway would send an empty user message.
    if (!resp.awaitingToolResults) return;

    messages.push({ role: "user", content: toolResults });
  }
}

async function executeTool({
  toolName,
  toolInput,
}: BlockToolUse): Promise<[string, boolean]> {
  console.log(`[tool] ${toolName} ${JSON.stringify(toolInput)}\n`);
  //Alternatively this could be per tool
  if (!(await confirm())) {
    return ["user denied this tool call", true];
  }
  try {
    switch (toolName) {
      case "bash": {
        const { command } = toolInput as { command: string };
        const res = spawnSync("sh", ["-c", `exec 2>&1\n${command}`], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "pipe"],
          maxBuffer: 10 * 1024 * 1024,
        });
        const out = res.stdout ?? "";
        if (res.error)
          return [`${out}\n[exit error: ${res.error.message}]`, true];
        if (res.signal)
          return [`${out}\n[exit error: signal ${res.signal}]`, true];
        if (res.status !== 0)
          return [`${out}\n[exit error: exit status ${res.status}]`, true];
        return [out, false];
      }
      case "read_file": {
        const { path } = toolInput as { path: string };
        return [readFileSync(path, "utf8"), false];
      }
      case "write_file": {
        const { path, content } = toolInput as {
          path: string;
          content: string;
        };
        writeFileSync(path, content);
        return [`wrote ${Buffer.byteLength(content)} bytes to ${path}`, false];
      }
      default:
        return [`unknown tool: ${toolName}`, true];
    }
  } catch (err) {
    return [`error: ${err instanceof Error ? err.message : String(err)}`, true];
  }
}

function confirm(): Promise<boolean> {
  return new Promise((resolve) => {
    rl.question("Allow? [y/N] ", (answer) => {
      resolve(/^y(es)?$/i.test(answer.trim()));
    });
  });
}
