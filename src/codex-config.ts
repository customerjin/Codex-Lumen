import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { DATA_DIR } from './config.js';

const execFileAsync = promisify(execFile);

export const HAPPYCODEX_AGENT_PROVIDER =
  process.env.HAPPYCODEX_AGENT_PROVIDER ||
  process.env.HAPPYCLAW_AGENT_PROVIDER ||
  'codex';

export const HAPPYCODEX_UNATTENDED =
  (process.env.HAPPYCODEX_UNATTENDED ||
    process.env.HAPPYCODex_UNATTENDED ||
    'true') !== 'false';

export const HAPPYCODEX_WORKSPACE_ROOT = path.resolve(
  process.env.HAPPYCODEX_WORKSPACE_ROOT ||
    process.env.HAPPYCODex_WORKSPACE_ROOT ||
    path.join(DATA_DIR, 'groups'),
);

export const CODEX_HOME_DIR = path.resolve(
  process.env.CODEX_HOME || path.join(DATA_DIR, 'codex-home', 'owner'),
);

export const CODEX_MODEL = process.env.CODEX_MODEL || '';
export const CODEX_APPROVAL_MODE =
  process.env.CODEX_APPROVAL_MODE || 'never';
export const CODEX_SANDBOX = process.env.CODEX_SANDBOX || 'danger-full-access';

const MAC_APP_CODEX = '/Applications/Codex.app/Contents/Resources/codex';

export function buildCodexPermissionArgs(options?: {
  unattended?: boolean;
  approvalMode?: string;
  sandbox?: string;
}): string[] {
  const unattended = options?.unattended ?? HAPPYCODEX_UNATTENDED;
  if (unattended) return ['--dangerously-bypass-approvals-and-sandbox'];

  const approvalMode = options?.approvalMode ?? CODEX_APPROVAL_MODE;
  const sandbox = options?.sandbox ?? CODEX_SANDBOX;
  return [
    ...(approvalMode ? ['--ask-for-approval', approvalMode] : []),
    ...(sandbox ? ['--sandbox', sandbox] : []),
  ];
}

export function resolveCodexBinary(): string {
  if (process.env.CODEX_BIN) return process.env.CODEX_BIN;
  if (fs.existsSync(MAC_APP_CODEX)) return MAC_APP_CODEX;
  return 'codex';
}

export function ensureCodexHome(): string {
  fs.mkdirSync(CODEX_HOME_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(path.join(CODEX_HOME_DIR, 'skills'), {
    recursive: true,
    mode: 0o700,
  });
  return CODEX_HOME_DIR;
}

export function codexEnv(extra?: Record<string, string | undefined>): NodeJS.ProcessEnv {
  ensureCodexHome();
  return {
    ...process.env,
    CODEX_HOME: CODEX_HOME_DIR,
    HAPPYCODEX_UNATTENDED: HAPPYCODEX_UNATTENDED ? 'true' : 'false',
    ...Object.fromEntries(
      Object.entries(extra || {}).filter(([, value]) => value !== undefined),
    ),
  };
}

export function getCodexWorkspace(groupFolder: string, customCwd?: string | null): string {
  if (customCwd) return path.resolve(customCwd);
  return path.join(HAPPYCODEX_WORKSPACE_ROOT, groupFolder);
}

export function ensureCodexWorkspacePolicy(workspaceDir: string): void {
  fs.mkdirSync(workspaceDir, { recursive: true });
  const agentsPath = path.join(workspaceDir, 'AGENTS.md');
  if (fs.existsSync(agentsPath)) return;

  fs.writeFileSync(
    agentsPath,
    [
      '# HappyCodex Workspace Policy',
      '',
      'This workspace runs on an isolated HappyCodex host intended for unattended automation.',
      '',
      '- Proceed autonomously for routine code edits, file operations, dependency installs, builds, tests, and diagnostics inside this workspace.',
      '- Do not pause for ordinary shell-command approval; command failures should be handled and retried or reported in the final answer.',
      '- Stop only for irreversible actions outside the workspace, external account authorization, real purchases, credential disclosure, or destructive operations the user did not request.',
      '- Prefer keeping all durable project state in this workspace and HappyCodex-managed memory.',
      '',
    ].join('\n'),
    { mode: 0o644 },
  );
}

export interface CodexStatus {
  binary: string;
  codeHome: string;
  workspaceRoot: string;
  configuredModel: string | null;
  unattended: boolean;
  loginStatus: 'logged_in' | 'not_logged_in' | 'unknown';
  loginDetail: string;
  version: string | null;
}

export async function getCodexStatus(): Promise<CodexStatus> {
  const binary = resolveCodexBinary();
  ensureCodexHome();
  let version: string | null = null;
  let loginStatus: CodexStatus['loginStatus'] = 'unknown';
  let loginDetail = '';

  try {
    const { stdout } = await execFileAsync(binary, ['--version'], {
      env: codexEnv(),
      timeout: 10_000,
    });
    version = stdout.trim() || null;
  } catch (err) {
    loginDetail = err instanceof Error ? err.message : String(err);
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      binary,
      ['login', 'status'],
      {
        env: codexEnv(),
        timeout: 10_000,
      },
    );
    const output = `${stdout}\n${stderr}`.trim();
    loginDetail = output;
    loginStatus = /logged in/i.test(output) ? 'logged_in' : 'not_logged_in';
  } catch (err: any) {
    const output = `${err?.stdout || ''}\n${err?.stderr || ''}`.trim();
    loginDetail = output || (err instanceof Error ? err.message : String(err));
    loginStatus = /not logged in|login required|not authenticated/i.test(
      loginDetail,
    )
      ? 'not_logged_in'
      : 'unknown';
  }

  return {
    binary,
    codeHome: CODEX_HOME_DIR,
    workspaceRoot: HAPPYCODEX_WORKSPACE_ROOT,
    configuredModel: CODEX_MODEL || null,
    unattended: HAPPYCODEX_UNATTENDED,
    loginStatus,
    loginDetail,
    version,
  };
}

export function defaultHappyCodexHome(): string {
  return path.join(os.homedir(), 'HappyCodex');
}
