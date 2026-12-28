# swe-harness

A small coding agent that runs in the terminal, written in TypeScript. You type a request, and the agent calls the model in a loop, running the tools it asks for (shell commands, file reads and writes, web fetches...) until it has an answer.

## Features

- **Agent loop**: calls the model and executes tools until it replies without a tool call, with a maximum number of turns.
- **Tools**: `bash`, `read_file`, `write_file`, `git_diff` and `web_fetch`.
- **Confirmation**: every tool call needs your approval before it runs, including the ones made by subagents.
- **Subagents**: `research` and `code_review` run with their own context and a limited set of tools. The main agent calls them as tools and only gets back their final answer.
- **Context compaction**: sliding window or summary of the older messages, run with `/compact`.
- **Saved conversations**: save a conversation to disk and load it later.
- **Providers interface**: Claude, plus a mock provider for unit testing. Easy to swap LLM providers.

## Getting started

Create a `.env` file in the project root:

```
ANTHROPIC_API_KEY=your-api-key
```

Then install the dependencies and start the agent:

```bash
npm install
npm run dev
```

## Commands

| Command                               | Description                                                 |
| ------------------------------------- | ----------------------------------------------------------- |
| `/help`                               | Show available commands                                     |
| `/model [name]`                       | Show or change the model                                    |
| `/clear`                              | Clear conversation history                                  |
| `/tools`                              | List available tools                                        |
| `/save [name]`                        | Save the conversation (default name: a timestamp)           |
| `/load [name]`                        | Replace the conversation with a saved one (default: latest) |
| `/compact [sliding\|summarize\|none]` | Compact the conversation now                                |
| `/exit`                               | Exit the harness                                            |

## TODOs

- [ ] MCP support
- [ ] Prompt caching

## Project layout

```
src/
  index.ts              entry point: REPL, main system prompt, registers the subagents
  agent/
    agent.ts            Agent class: agent loop, conversation, tool confirmation
  api/
    types.ts            shared types: messages, content blocks, tool definitions
  commands/
    commands.ts         slash commands
  compactor/
    compactor.ts        Compactor interface, safe split point, transcript rendering
    noncompactation.ts  no compaction (default)
    sliding-window.ts   keeps only the most recent messages
    summarize.ts        summarizes older messages with the model
    logging.ts          wraps a compactor and logs before/after to a file
  providers/
    provider.ts         Provider interface
    antrophic.ts        Claude, through the Anthropic SDK
    mock-provider.ts    mock provider, no network
  subagent/
    subagent.ts         Subagent interface
    research.ts         investigates the code (read_file only)
    code-review.ts      reviews code changes (read_file and bash)
  tools/
    registry.ts         Tool interface and ToolRegistry
    index.ts            default registry with the built-in tools
    bash.ts             runs shell commands (120s timeout)
    read-file.ts        reads a file
    write-file.ts       creates or overwrites a file
    git-diff.ts         shows uncommitted changes
    web-fetch.ts        fetches a URL as text (100 KB limit)
    delegate.ts         exposes a subagent as a tool
```
