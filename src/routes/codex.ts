import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

import { Hono } from 'hono';

import type { Variables } from '../web-context.js';
import { authMiddleware } from '../middleware/auth.js';
import type { AuthUser } from '../types.js';
import {
  CODEX_HOME_DIR,
  CODEX_MODEL,
  CODEX_SANDBOX,
  CODEX_APPROVAL_MODE,
  HAPPYCODEX_UNATTENDED,
  HAPPYCODEX_WORKSPACE_ROOT,
  codexEnv,
  getCodexStatus,
  resolveCodexBinary,
} from '../codex-config.js';

const execFileAsync = promisify(execFile);
const codexRoutes = new Hono<{ Variables: Variables }>();

const FALLBACK_MODELS = [
  {
    slug: 'gpt-5.5',
    description: 'Frontier model for complex coding, research, and real-world work.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: ['fast'],
  },
  {
    slug: 'gpt-5.4',
    description: 'Strong model for everyday coding.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: ['fast'],
  },
  {
    slug: 'gpt-5.4-mini',
    description: 'Small, fast, and cost-efficient model for simpler coding tasks.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: [],
  },
  {
    slug: 'gpt-5.3-codex-spark',
    description: 'Ultra-fast coding model.',
    default_reasoning_level: 'high',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: [],
  },
  {
    slug: 'gpt-5.3-codex',
    description: 'Coding-optimized model.',
    default_reasoning_level: 'medium',
    supported_reasoning_levels: ['low', 'medium', 'high', 'xhigh'],
    additional_speed_tiers: [],
  },
];

function readCodexModels(): unknown[] {
  const cachePath = path.join(CODEX_HOME_DIR, 'models_cache.json');
  try {
    const raw = JSON.parse(fs.readFileSync(cachePath, 'utf-8')) as {
      models?: unknown[];
    };
    if (Array.isArray(raw.models) && raw.models.length > 0) {
      return raw.models;
    }
  } catch {
    // Cache is created by Codex after login; fall back before first refresh.
  }
  return FALLBACK_MODELS;
}

function requireAdmin(user: AuthUser): boolean {
  return (
    user.role === 'admin' ||
    user.permissions.includes('manage_system_config')
  );
}

codexRoutes.get('/status', authMiddleware, async (c) => {
  const user = c.get('user') as AuthUser;
  if (!requireAdmin(user)) return c.json({ error: 'Access denied' }, 403);
  return c.json(await getCodexStatus());
});

codexRoutes.get('/models', authMiddleware, (c) => {
  return c.json({ models: readCodexModels() });
});

codexRoutes.post('/doctor', authMiddleware, async (c) => {
  const user = c.get('user') as AuthUser;
  if (!requireAdmin(user)) return c.json({ error: 'Access denied' }, 403);
  const binary = resolveCodexBinary();
  try {
    const { stdout, stderr } = await execFileAsync(binary, ['doctor'], {
      env: codexEnv(),
      timeout: 30_000,
    });
    return c.json({ success: true, output: `${stdout}${stderr}`.trim() });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        output: `${err?.stdout || ''}${err?.stderr || ''}`.trim(),
        error: err?.message || 'codex doctor failed',
      },
      500,
    );
  }
});

codexRoutes.post('/mcp/memory/install', authMiddleware, async (c) => {
  const user = c.get('user') as AuthUser;
  if (!requireAdmin(user)) return c.json({ error: 'Access denied' }, 403);
  const binary = resolveCodexBinary();
  const serverPath = path.join(process.cwd(), 'dist', 'happycodex-mcp-server.js');
  try {
    await execFileAsync(
      binary,
      [
        'mcp',
        'remove',
        'happycodex-memory',
      ],
      { env: codexEnv(), timeout: 15_000 },
    ).catch(() => undefined);
    const { stdout, stderr } = await execFileAsync(
      binary,
      [
        'mcp',
        'add',
        'happycodex-memory',
        '--env',
        `HAPPYCODEX_PROJECT_ROOT=${process.cwd()}`,
        '--',
        process.execPath,
        serverPath,
      ],
      { env: codexEnv(), timeout: 30_000 },
    );
    return c.json({ success: true, output: `${stdout}${stderr}`.trim() });
  } catch (err: any) {
    return c.json(
      {
        success: false,
        output: `${err?.stdout || ''}${err?.stderr || ''}`.trim(),
        error: err?.message || 'failed to install HappyCodex memory MCP',
      },
      500,
    );
  }
});

codexRoutes.get('/config', authMiddleware, (c) => {
  const user = c.get('user') as AuthUser;
  if (!requireAdmin(user)) return c.json({ error: 'Access denied' }, 403);
  return c.json({
    CODEX_HOME: CODEX_HOME_DIR,
    HAPPYCODEX_WORKSPACE_ROOT,
    CODEX_MODEL: CODEX_MODEL || null,
    CODEX_APPROVAL_MODE,
    CODEX_SANDBOX,
    CODEX_UNATTENDED: HAPPYCODEX_UNATTENDED,
  });
});

export default codexRoutes;
