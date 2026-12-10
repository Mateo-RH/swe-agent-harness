import { Message } from "../providers/provider.js";
import { Compactor, safeSplitPoint } from "./compactor.js";

export class SlidingWindow implements Compactor {
  constructor(private keepLast: number) {}

  async compact(messages: Message[]) {
    return messages.length <= this.keepLast
      ? messages
      : messages.slice(
          safeSplitPoint(messages, messages.length - this.keepLast)
        );
  }
}
