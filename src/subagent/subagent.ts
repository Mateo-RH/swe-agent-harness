export interface Subagent {
  name: string;
  description: string;
  run: (task: string) => Promise<string>; // Resolves to the final answer.
}
