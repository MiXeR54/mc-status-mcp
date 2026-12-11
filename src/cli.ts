#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createMcStatusMcpServer } from "./server.js";

async function main(): Promise<void> {
  const server = createMcStatusMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("mc-status-mcp failed to start:", error);
  process.exit(1);
});
