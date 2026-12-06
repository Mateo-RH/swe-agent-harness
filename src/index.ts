import * as readline from "node:readline";
import { stdin as input, stdout as output } from "node:process";
import Anthropic from "@anthropic-ai/sdk";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const messages: Anthropic.MessageParam[] = [];
const client = new Anthropic();

const systemPrompt = `You are a coding assistant running in a terminal. You have three tools:
bash, read_file, write_file. Be concise.`;

const tools: Anthropic.ToolUnion[] = [
  {
    name: "bash",
    description: "Run a shell command and return its combined stdout/stderr.",
    input_schema: {
      type: "object",
      properties: {
        command: { type: "string", description: "The command to run." },
      },
      required: ["command"],
    },
  },
  {
    name: "read_file",
    description: "Read the contents of a file at the given path.",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Filesystem path to read." },
      },
      required: ["path"],
    },
  },
  {
    name: "write_file",
    description: "Write content to a file (creating or overwriting it).",
    input_schema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Filesystem path to write." },
        content: { type: "string", description: "The bytes to write." },
      },
      required: ["path", "content"],
    },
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
async function agentLoop(messages: Anthropic.MessageParam[]): Promise<void> {
  while (true) {
    const resp = await client.messages.create({
      model: "claude-opus-4-7",
      max_tokens: 8192,
      system: [{ type: "text", text: systemPrompt }],
      messages,
      tools,
    });
    messages.push({ role: "assistant", content: resp.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of resp.content) {
      switch (block.type) {
        case "text":
          console.log(block.text);
          break;
        case "tool_use": {
          const [res, isErr] = await executeTool(
            block.name,
            JSON.stringify(block.input)
          );
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: res,
            is_error: isErr,
          });
          break;
        }
        default:
          break;
      }
    }

    if (resp.stop_reason !== "tool_use") return;

    // All results go back in one user message, then Claude continues.
    messages.push({ role: "user", content: toolResults });
  }
}

async function executeTool(
  name: string,
  rawInput: string
): Promise<[string, boolean]> {
  console.log(`[tool] ${name} ${rawInput}\n`);
  //Alternatively this could be per tool
  if (!(await confirm())) {
    return ["user denied this tool call", true];
  }
  try {
    switch (name) {
      case "bash": {
        const { command } = JSON.parse(rawInput) as { command: string };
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
        const { path } = JSON.parse(rawInput) as { path: string };
        return [readFileSync(path, "utf8"), false];
      }
      case "write_file": {
        const { path, content } = JSON.parse(rawInput) as {
          path: string;
          content: string;
        };
        writeFileSync(path, content);
        return [`wrote ${Buffer.byteLength(content)} bytes to ${path}`, false];
      }
      default:
        return [`unknown tool: ${name}`, true];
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
