import { ToolRegistry } from "./registry.js";
import { BashTool } from "./bash.js";
import { ReadFileTool } from "./read-file.js";
import { WriteFileTool } from "./write-file.js";
import { GitDiffTool } from "./git-diff.js";
import { WebFetchTool } from "./web-fetch.js";

export const defaultRegistry = new ToolRegistry();
defaultRegistry.register(new BashTool());
defaultRegistry.register(new ReadFileTool());
defaultRegistry.register(new WriteFileTool());
defaultRegistry.register(new GitDiffTool());
defaultRegistry.register(new WebFetchTool());
