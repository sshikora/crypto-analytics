// stdout carries the MCP protocol, so anything the services log goes to stderr instead
console.log = console.error;
console.info = console.error;

import * as dotenv from 'dotenv';
dotenv.config({ quiet: true });

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { liveData } from './agentData';
import { createMcpServer } from './mcpServer';

createMcpServer(liveData)
  .connect(new StdioServerTransport())
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
