import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { initDatabase } from './db.js';
import {
  appendHappyCodexMemory,
  listHappyCodexMemory,
  searchHappyCodexMemory,
  updateHappyCodexMemory,
} from './happycodex-memory.js';

initDatabase();

const server = new McpServer({
  name: 'happycodex-memory',
  version: '1.0.0',
});

server.registerTool(
  'memory_search',
  {
    title: 'Search HappyCodex memory',
    description: 'Search durable HappyCodex memory shared across Web, IM, and Codex.',
    inputSchema: {
      query: z.string().describe('Text to search for.'),
      scope: z.string().optional().describe('Optional scope, such as global or group:main.'),
      limit: z.number().int().min(1).max(50).optional(),
    },
  },
  async ({ query, scope, limit }) => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          searchHappyCodexMemory({ query, scope, limit }),
          null,
          2,
        ),
      },
    ],
  }),
);

server.registerTool(
  'memory_list',
  {
    title: 'List HappyCodex memory',
    description: 'List recent durable HappyCodex memory items.',
    inputSchema: {
      scope: z.string().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
  },
  async ({ scope, limit }) => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify(listHappyCodexMemory({ scope, limit }), null, 2),
      },
    ],
  }),
);

server.registerTool(
  'memory_append',
  {
    title: 'Append HappyCodex memory',
    description: 'Append a durable memory item when the user explicitly asks to remember something.',
    inputSchema: {
      content: z.string().min(1),
      scope: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
  },
  async ({ content, scope, tags }) => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          appendHappyCodexMemory({
            scope: scope || 'global',
            content,
            tags,
            source: 'codex-mcp',
          }),
          null,
          2,
        ),
      },
    ],
  }),
);

server.registerTool(
  'memory_update',
  {
    title: 'Update HappyCodex memory',
    description: 'Update an existing durable HappyCodex memory item by id.',
    inputSchema: {
      id: z.string().min(1),
      content: z.string().min(1),
      scope: z.string().optional(),
      tags: z.array(z.string()).optional(),
    },
  },
  async ({ id, content, scope, tags }) => ({
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          updateHappyCodexMemory({
            id,
            scope: scope || 'global',
            content,
            tags,
            source: 'codex-mcp',
          }),
          null,
          2,
        ),
      },
    ],
  }),
);

await server.connect(new StdioServerTransport());
