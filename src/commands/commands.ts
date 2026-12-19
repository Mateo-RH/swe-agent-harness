import * as path from "node:path";
import { fileURLToPath } from "node:url";
import * as fs from "node:fs";
import { Message } from "../api/types.js";
import { Agent } from "../agent/agent.js";
import { Compactor } from "../compactor/compactor.js";
import { SlidingWindow } from "../compactor/sliding-window.js";
import { Summarize } from "../compactor/summarize.js";
import { NonCompactation } from "../compactor/noncompactation.js";

// <project root>/conversations, whether running from src/ (tsx) or dist/ (node).
// This file is in src/commands/ (or dist/commands/), hence two levels up.
const CONVERSATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "conversations"
);

const commands: Record<
  string,
  {
    description: string;
    usage?: string;
    run: (agent: Agent, args: string) => void | Promise<void>;
  }
> = {
  help: {
    description: "show available commands",
    run: cmdHelp,
  },
  model: {
    description: "show or change the model",
    usage: "/model [name]",
    run: cmdModel,
  },
  clear: {
    description: "clear conversation history",
    run: cmdClear,
  },
  tools: {
    description: "list available tools",
    run: cmdTools,
  },
  save: {
    description: "save the conversation (default name: a timestamp)",
    usage: "/save [name]",
    run: cmdSave,
  },
  load: {
    description: "replace the conversation with a saved one (default: latest)",
    usage: "/load [name]",
    run: cmdLoad,
  },
  compact: {
    description:
      "compact now: the configured strategy, or an ad-hoc sliding / summarize / none",
    usage: "/compact [sliding|summarize|none]",
    run: cmdCompact,
  },
  verbose: {
    description: "toggle live before/after printing on compaction",
    usage: "/verbose [on|off]",
    run: cmdVerbose,
  },
  exit: {
    description: "exit the harness",
    run: cmdExit,
  },
};

function cmdHelp(_agent: Agent): void {
  const usages = Object.entries(commands).map(([name, c]) => ({
    usage: c.usage ?? `/${name}`,
    description: c.description,
  }));
  const width = Math.max(...usages.map((u) => u.usage.length));
  for (const u of usages)
    console.log(`${u.usage.padEnd(width)}  ${u.description}`);
}

function cmdModel(agent: Agent, args: string): void {
  if (args === "") {
    console.log(`current: ${agent.provider.model}`);
    if (agent.provider.availableModels) {
      console.log("suggestions:");
      for (const m of agent.provider.availableModels) console.log(`  ${m}`);
    }
    return;
  }
  agent.provider.model = args;
}

function cmdClear(agent: Agent): void {
  agent.messages.length = 0;
  console.log("conversation cleared");
}

function cmdTools(agent: Agent): void {
  for (const t of agent.tools) {
    console.log(`${t.name.padEnd(12)} ${t.description}`);
  }
}

function cmdSave(agent: Agent, args: string): void {
  // e.g. 2026-12-08T14-03-22 (no colons, so it's a valid name everywhere)
  const name = args || new Date().toISOString().slice(0, 19).replace(/:/g, "-");
  const file = conversationPath(name);
  try {
    fs.mkdirSync(CONVERSATIONS_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(agent.messages, null, 2) + "\n");
    console.log(`saved ${agent.messages.length} message(s) to ${file}`);
  } catch (err) {
    console.log(`could not save to ${file}: ${(err as Error).message}`);
  }
}

function cmdLoad(agent: Agent, args: string): void {
  const file = args ? conversationPath(args) : latestConversation();
  if (!file) {
    console.log(`no saved conversations in ${CONVERSATIONS_DIR}`);
    return;
  }
  let loaded: unknown;
  try {
    loaded = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    console.log(`could not load ${file}: ${(err as Error).message}`);
    return;
  }
  if (!isMessageList(loaded)) {
    console.log(`could not load ${file}: not a list of messages`);
    return;
  }
  // The agent hands out its own array, so replace its contents in place.
  agent.messages.length = 0;
  agent.messages.push(...loaded);
  console.log(`loaded ${agent.messages.length} message(s) from ${file}`);
}

// Every conversation lives in CONVERSATIONS_DIR: a name is reduced to its last
// path segment (so "../x" can't escape the directory) and gets ".json" added.
function conversationPath(name: string): string {
  const base = path.basename(name);
  return path.join(
    CONVERSATIONS_DIR,
    base.endsWith(".json") ? base : `${base}.json`
  );
}

// The most recently modified saved conversation, or undefined if there are none.
function latestConversation(): string | undefined {
  let files: string[];
  try {
    files = fs
      .readdirSync(CONVERSATIONS_DIR)
      .filter((f) => f.endsWith(".json"));
  } catch {
    return undefined;
  }
  return files
    .map((f) => path.join(CONVERSATIONS_DIR, f))
    .map((p) => ({ p, mtime: fs.statSync(p).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)[0]?.p;
}

// A shallow shape check, enough to reject the wrong file before it reaches
// the provider; it doesn't validate every block field.
function isMessageList(value: unknown): value is Message[] {
  return (
    Array.isArray(value) &&
    value.every(
      (m) =>
        typeof m === "object" &&
        m !== null &&
        (m.role === "user" || m.role === "assistant") &&
        Array.isArray(m.content) &&
        m.content.every(
          (b: unknown) =>
            typeof b === "object" &&
            b !== null &&
            ["text", "toolUse", "toolResult"].includes(
              (b as { type?: unknown }).type as string
            )
        )
    )
  );
}

async function cmdCompact(agent: Agent, args: string): Promise<void> {
  // Ad-hoc strategies; with no argument it runs the agent's own.
  const adHocCompactors: Record<string, () => Compactor> = {
    sliding: () => new SlidingWindow(6),
    // Threshold 0 so it always fires; keeps the last 6 messages verbatim.
    summarize: () => new Summarize(agent.provider, 0, 6),
    none: () => new NonCompactation(),
  };
  let compactor: Compactor;
  if (args === "") {
    compactor = agent.compactor;
  } else if (Object.hasOwn(adHocCompactors, args)) {
    compactor = adHocCompactors[args]();
  } else {
    console.log("usage: /compact [sliding|summarize|none]");
    return;
  }
  const label = compactor.constructor.name;
  try {
    const { before, after } = await agent.compact(compactor);
    if (before === after)
      console.log(`[${label}] nothing to compact (${before} messages)`);
  } catch (err) {
    console.log(`[${label}] compaction error: ${(err as Error).message}`);
  }
}

function cmdVerbose(agent: Agent, args: string): void {
  if (args === "") agent.verbose = !agent.verbose;
  else if (args === "on" || args === "off") agent.verbose = args === "on";
  else {
    console.log("usage: /verbose [on|off]");
    return;
  }
  console.log(`verbose compaction: ${agent.verbose ? "on" : "off"}`);
}

function cmdExit(_agent: Agent): void {
  process.exit(0);
}

export async function runCommand(agent: Agent, line: string): Promise<void> {
  const rest = line.slice(1);
  const space = rest.indexOf(" ");
  const name = space === -1 ? rest : rest.slice(0, space);
  const args = space === -1 ? "" : rest.slice(space + 1).trim();

  const c = Object.hasOwn(commands, name) ? commands[name] : undefined;
  if (!c) {
    console.log(`unknown command: /${name} (try /help)`);
    return;
  }
  await c.run(agent, args);
}
