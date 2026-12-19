import { Message } from "../api/types.js";
import { Provider } from "../providers/provider.js";
import { Compactor, renderTranscript, safeSplitPoint } from "./compactor.js";

const DEFAULT_INSTRUCTIONS =
  "Summarize the following conversation concisely. Preserve facts, decisions, " +
  "file paths, code identifiers, and anything else needed to continue the " +
  "conversation. Output the summary directly with no preamble.";

export class Summarize implements Compactor {
  constructor(
    private provider: Provider,
    private threshold: number,
    private keepRecent: number
  ) {}

  async compact(messages: Message[]) {
    if (messages.length < this.threshold) return messages;

    const split = safeSplitPoint(messages, messages.length - this.keepRecent);
    if (split === 0) return messages;
    const old = messages.slice(0, split);
    const recent = messages.slice(split);

    const resp = await this.provider.send(
      [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `${DEFAULT_INSTRUCTIONS}\n\n${renderTranscript(old)}`,
            },
          ],
        },
      ],
      []
    );

    const summary = resp.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    if (!summary) throw new Error("summarize: empty response");

    // safeSplitPoint guarantees recent[0] is a plain-text user message. Put
    // the summary in front of its content rather than adding a separate
    // message, so user and assistant messages still alternate.
    const [first, ...rest] = recent;
    return [
      {
        role: "user" as const,
        content: [
          {
            type: "text" as const,
            text: `[earlier conversation summary]\n${summary}`,
          },
          ...first.content,
        ],
      },
      ...rest,
    ];
  }
}
