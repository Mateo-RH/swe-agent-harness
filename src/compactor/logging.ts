// Wraps any Compactor and appends a before/after entry to a file

import { appendFileSync } from "node:fs";
import { Message } from "../providers/provider.js";
import { Compactor, renderTranscript } from "./compactor.js";

// every time the wrapped compactor actually shortens the conversation.
export class LoggingCompactor implements Compactor {
  constructor(
    readonly inner: Compactor,
    private filePath = "compactions.log"
  ) {}

  async compact(messages: Message[]) {
    const after = await this.inner.compact(messages); // errors go up to the agent unchanged
    if (after.length === messages.length) return after;

    try {
      appendFileSync(
        this.filePath,
        [
          "=========================",
          `[${new Date().toISOString()}] ${
            this.inner.constructor.name
          } compaction`,
          `BEFORE (${messages.length} messages):`,
          renderTranscript(messages, Infinity),
          "---",
          `AFTER (${after.length} messages):`,
          renderTranscript(after, Infinity),
          "",
        ].join("\n")
      );
    } catch (err) {
      console.log(`compaction log write failed: ${(err as Error).message}`);
    }
    return after;
  }
}
