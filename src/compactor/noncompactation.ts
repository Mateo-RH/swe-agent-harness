import { Message } from "../api/types.js";
import { Compactor } from "./compactor.js";

export class NonCompactation implements Compactor {
  constructor() {}

  async compact(messages: Message[]) {
    return messages;
  }
}
