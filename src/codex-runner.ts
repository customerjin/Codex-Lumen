import type { ChildProcess } from 'node:child_process';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { getSystemSettings } from './runtime-config.js';
import { logger } from './logger.js';
import type { ContainerInput, ContainerOutput } from './container-runner.js';
import type { RegisteredGroup, StreamEvent } from './types.js';
import {
  CODEX_HOME_DIR,
  CODEX_MODEL,
  buildCodexPermissionArgs,
  codexEnv,
  ensureCodexHome,
  ensureCodexWorkspacePolicy,
  getCodexWorkspace,
  resolveCodexBinary,
} from './codex-config.js';
import { prepareCodexImageArtifacts } from './codex-artifacts.js';
import { buildMemoryContextPack } from './happycodex-memory.js';
import { setCodexSession } from './db.js';

function writeTempImages(
  images: ContainerInput['images'],
  runDir: string,
): string[] {
  if (!images || images.length === 0) return [];
  const imageDir = path.join(runDir, 'images');
  fs.mkdirSync(imageDir, { recursive: true, mode: 0o700 });
  return images.map((image, index) => {
    const ext = image.mimeType?.includes('png')
      ? 'png'
      : image.mimeType?.includes('webp')
        ? 'webp'
        : 'jpg';
    const file = path.join(imageDir, `image-${index + 1}.${ext}`);
    fs.writeFileSync(file, Buffer.from(image.data, 'base64'), { mode: 0o600 });
    return file;
  });
}

function buildPrompt(group: RegisteredGroup, input: ContainerInput): string {
  const memoryPack = buildMemoryContextPack({
    groupFolder: group.folder,
    chatJid: input.chatJid,
  });
  const parts = [
    memoryPack,
    '<happycodex_runtime>',
    'You are running through HappyCodex on an isolated host. Work autonomously inside the configured workspace.',
    `Current group folder: ${group.folder}`,
    input.agentName ? `Current agent: ${input.agentName}` : '',
    '</happycodex_runtime>',
    input.prompt,
  ].filter(Boolean);
  return parts.join('\n\n');
}

function buildCodexModelArgs(group: RegisteredGroup): string[] {
  const model = group.codex_model || CODEX_MODEL;
  return [
    ...(model ? ['-m', model] : []),
    ...(group.codex_reasoning_effort
      ? [
          '-c',
          `model_reasoning_effort=${JSON.stringify(group.codex_reasoning_effort)}`,
        ]
      : []),
    ...(group.codex_service_tier
      ? ['-c', `service_tier=${JSON.stringify(group.codex_service_tier)}`]
      : []),
  ];
}

function collectString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(collectString).filter(Boolean).join('');
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    for (const key of ['text', 'content', 'message', 'output_text']) {
      const text = collectString(obj[key]);
      if (text) return text;
    }
  }
  return '';
}

function extractTextDelta(event: Record<string, unknown>): string {
  const type = String(event.type || event.eventType || '');
  if (!/delta|message|output|response|item/i.test(type)) return '';
  for (const key of ['delta', 'text', 'content', 'message', 'output_text']) {
    const text = collectString(event[key]);
    if (text) return text;
  }
  const item = event.item;
  if (item && typeof item === 'object') {
    const text = collectString(item);
    if (text) return text;
  }
  return '';
}

function extractSessionId(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const obj = value as Record<string, unknown>;
  for (const key of [
    'session_id',
    'sessionId',
    'conversation_id',
    'conversationId',
    'thread_id',
    'threadId',
  ]) {
    const candidate = obj[key];
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  for (const child of Object.values(obj)) {
    const nested = extractSessionId(child);
    if (nested) return nested;
  }
  return undefined;
}

function walkFiles(root: string, out: string[] = []): string[] {
  if (!fs.existsSync(root)) return out;
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function findNewestCodexSessionId(startMs: number): string | undefined {
  const sessionsRoot = path.join(CODEX_HOME_DIR, 'sessions');
  const files = walkFiles(sessionsRoot)
    .map((file) => {
      try {
        return { file, stat: fs.statSync(file) };
      } catch {
        return null;
      }
    })
    .filter(
      (item): item is { file: string; stat: fs.Stats } =>
        !!item && item.stat.mtimeMs >= startMs - 2000,
    )
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

  for (const { file } of files) {
    const baseMatch = path.basename(file).match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
    if (baseMatch) return baseMatch[0];
    try {
      const content = fs.readFileSync(file, 'utf8').slice(0, 256_000);
      const jsonMatch = content.match(
        /"(?:session_id|sessionId|thread_id|threadId|id)"\s*:\s*"([^"]+)"/,
      );
      if (jsonMatch?.[1]) return jsonMatch[1];
    } catch {
      // ignore unreadable session files
    }
  }
  return undefined;
}

function ensureGitRoot(dir: string): void {
  if (fs.existsSync(path.join(dir, '.git'))) return;
  try {
    execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  } catch (err) {
    logger.warn({ err, dir }, 'Failed to initialize HappyCodex git workspace');
  }
}

export async function runCodexHostAgent(
  group: RegisteredGroup,
  input: ContainerInput,
  onProcess: (
    proc: ChildProcess,
    identifier: string,
    selectedProviderId: string | null,
  ) => void,
  onOutput?: (output: ContainerOutput) => Promise<void>,
): Promise<ContainerOutput> {
  const startTime = Date.now();
  ensureCodexHome();
  const workspaceDir = getCodexWorkspace(group.folder, group.customCwd);
  ensureCodexWorkspacePolicy(workspaceDir);
  ensureGitRoot(workspaceDir);

  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'happycodex-run-'));
  const outputFile = path.join(runDir, 'last-message.txt');
  const imageFiles = writeTempImages(input.images, runDir);
  const prompt = buildPrompt(group, input);
  const binary = resolveCodexBinary();
  const args = [
    '-C',
    workspaceDir,
    ...buildCodexPermissionArgs(),
    'exec',
    ...(input.sessionId ? ['resume'] : []),
    '--json',
    '--skip-git-repo-check',
    '-o',
    outputFile,
    ...buildCodexModelArgs(group),
    ...imageFiles.flatMap((file) => ['-i', file]),
    ...(input.sessionId ? [input.sessionId] : []),
    '-',
  ];

  logger.info(
    { group: group.name, workspaceDir, codexHome: CODEX_HOME_DIR },
    'Spawning Codex host agent',
  );

  const proc = spawn(binary, args, {
    cwd: workspaceDir,
    env: codexEnv(),
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: true,
  });
  const processId = `codex-${group.folder}-${Date.now()}`;
  onProcess(proc, processId, null);

  let stdout = '';
  let stderr = '';
  let lineBuffer = '';
  let streamedText = '';
  let newSessionId: string | undefined;
  let outputChain = Promise.resolve();
  const emit = (output: ContainerOutput): void => {
    if (!onOutput) return;
    outputChain = outputChain.then(() => onOutput(output)).catch((err) => {
      logger.error({ err, group: group.name }, 'Codex onOutput callback failed');
    });
  };

  proc.stdout.on('data', (data) => {
    const chunk = data.toString();
    stdout += chunk;
    lineBuffer += chunk;
    const lines = lineBuffer.split(/\r?\n/);
    lineBuffer = lines.pop() || '';
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const event = JSON.parse(line) as Record<string, unknown>;
        const sessionId = extractSessionId(event);
        if (sessionId) newSessionId = sessionId;
        const delta = extractTextDelta(event);
        if (delta) {
          streamedText += delta;
          const streamEvent: StreamEvent = {
            eventType: 'text_delta',
            text: delta,
            turnId: input.turnId,
            sessionId: newSessionId || input.sessionId,
          };
          emit({
            status: 'stream',
            result: null,
            streamEvent,
            turnId: input.turnId,
            sessionId: newSessionId || input.sessionId,
          });
        }
      } catch {
        logger.debug({ line }, 'Ignoring non-JSON Codex stdout line');
      }
    }
  });

  proc.stderr.on('data', (data) => {
    const chunk = data.toString();
    stderr += chunk;
    for (const line of chunk.trim().split('\n')) {
      if (line) logger.debug({ host: group.folder }, line);
    }
  });

  proc.stdin.on('error', (err) => {
    logger.error({ err, group: group.name }, 'Codex stdin write failed');
    try {
      if (proc.pid) process.kill(-proc.pid, 'SIGTERM');
      else proc.kill('SIGTERM');
    } catch {
      proc.kill('SIGTERM');
    }
  });
  proc.stdin.write(prompt);
  proc.stdin.end();

  const timeoutMs =
    group.containerConfig?.timeout || getSystemSettings().containerTimeout;
  let timedOut = false;
  let killTimer: ReturnType<typeof setTimeout> | null = null;
  const timeout = setTimeout(() => {
    timedOut = true;
    logger.error({ group: group.name, processId }, 'Codex host agent timeout');
    try {
      if (proc.pid) process.kill(-proc.pid, 'SIGTERM');
      else proc.kill('SIGTERM');
    } catch {
      proc.kill('SIGTERM');
    }
    killTimer = setTimeout(() => {
      try {
        if (proc.pid) process.kill(-proc.pid, 'SIGKILL');
        else proc.kill('SIGKILL');
      } catch {
        // already gone
      }
    }, 5000);
  }, timeoutMs);

  return await new Promise<ContainerOutput>((resolve) => {
    proc.on('close', async (code, signal) => {
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      await outputChain;
      const duration = Date.now() - startTime;
      if (!newSessionId) {
        newSessionId = findNewestCodexSessionId(startTime);
      }
      if (newSessionId) {
        setCodexSession(group.folder, newSessionId, input.agentId);
      }

      let finalMessage = streamedText.trim();
      try {
        if (fs.existsSync(outputFile)) {
          finalMessage = fs.readFileSync(outputFile, 'utf8').trim();
        }
      } catch (err) {
        logger.warn({ err, outputFile }, 'Failed to read Codex final output');
      }
      finalMessage = prepareCodexImageArtifacts(
        finalMessage,
        startTime,
        workspaceDir,
      );
      try {
        fs.rmSync(runDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup
      }

      if (timedOut) {
        resolve({
          status: 'error',
          result: null,
          error: `Codex host agent timed out after ${timeoutMs}ms`,
          sessionId: newSessionId || input.sessionId,
        });
        return;
      }
      if (code !== 0) {
        resolve({
          status: 'error',
          result: finalMessage || null,
          error: `Codex exited with ${signal || code}: ${stderr.slice(-2000)}`,
          sessionId: newSessionId || input.sessionId,
        });
        return;
      }

      const output: ContainerOutput = {
        status: 'success',
        result: finalMessage || stdout.trim() || null,
        newSessionId,
        sessionId: newSessionId || input.sessionId,
        turnId: input.turnId,
        finalizationReason: 'completed',
      };
      emit(output);
      await outputChain;
      logger.info({ group: group.name, duration }, 'Codex host agent completed');
      resolve(output);
    });

    proc.on('error', (err) => {
      clearTimeout(timeout);
      if (killTimer) clearTimeout(killTimer);
      try {
        fs.rmSync(runDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup
      }
      resolve({
        status: 'error',
        result: null,
        error: `Codex spawn error: ${err.message}`,
        sessionId: input.sessionId,
      });
    });
  });
}
