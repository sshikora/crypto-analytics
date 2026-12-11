import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { AgentData } from './agentData';
import { AGENT_TOOLS } from './tools';

export function createMcpServer(data: AgentData): McpServer {
  const server = new McpServer({ name: 'cryptoquantlab', version: '1.0.0' });

  for (const tool of AGENT_TOOLS) {
    server.registerTool(
      tool.name,
      {
        description: tool.description,
        inputSchema: tool.inputSchema.shape,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async (input: Record<string, unknown>) => {
        try {
          const output = await tool.run(input as never, data);
          return { content: [{ type: 'text' as const, text: JSON.stringify(output) }] };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          return { isError: true, content: [{ type: 'text' as const, text: message }] };
        }
      }
    );
  }

  return server;
}
