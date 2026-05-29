import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

import { CODEX_HOME_DIR } from './codex-config.js';
import { logger } from './logger.js';

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.ico',
]);

const GENERATED_IMAGES_ROOT = path.join(CODEX_HOME_DIR, 'generated_images');
const WORKSPACE_GENERATED_DIR = 'generated-images';

function isImagePath(value: string): boolean {
  return IMAGE_EXTENSIONS.has(path.extname(value).toLowerCase());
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

function fileHash(file: string): string | null {
  try {
    return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  } catch {
    return null;
  }
}

function relativeToWorkspace(workspaceDir: string, absoluteFile: string): string | null {
  const relative = path.relative(workspaceDir, absoluteFile);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

function normalizeWorkspacePath(value: string, workspaceDir: string): string | null {
  let candidate = value.trim().replace(/^<|>$/g, '');
  if (candidate === '/workspace/group') {
    candidate = workspaceDir;
  } else if (candidate.startsWith('/workspace/group/')) {
    candidate = path.join(workspaceDir, candidate.slice('/workspace/group/'.length));
  }

  if (!path.isAbsolute(candidate)) {
    candidate = path.resolve(workspaceDir, candidate);
  }

  const relative = relativeToWorkspace(workspaceDir, candidate);
  if (!relative || !isImagePath(candidate)) return null;
  try {
    if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null;
  } catch {
    return null;
  }
  return relative;
}

function cleanMarkdownHref(href: string): string {
  return href.trim().replace(/^<|>$/g, '').split(/\s+["'][^"']*["']$/)[0];
}

function extractMarkdownImageRefs(text: string): string[] {
  const refs: string[] = [];
  const imageOrLinkRe = /!?\[[^\]]*]\(([^)]+)\)/g;
  for (const match of text.matchAll(imageOrLinkRe)) {
    const href = cleanMarkdownHref(match[1] || '');
    if (href && isImagePath(href)) refs.push(href);
  }
  return refs;
}

function extractAbsoluteGeneratedImagePaths(text: string): string[] {
  const escapedRoot = GENERATED_IMAGES_ROOT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`${escapedRoot}[^\\s'"<>)]*\\.(?:png|jpe?g|webp|gif|bmp|ico)`, 'gi');
  return Array.from(new Set(Array.from(text.matchAll(re), (match) => match[0])));
}

function collectNewGeneratedImages(startMs: number): string[] {
  return walkFiles(GENERATED_IMAGES_ROOT)
    .filter((file) => {
      if (!isImagePath(file)) return false;
      try {
        return fs.statSync(file).mtimeMs >= startMs - 2000;
      } catch {
        return false;
      }
    })
    .sort((a, b) => {
      try {
        return fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs;
      } catch {
        return 0;
      }
    });
}

function uniqueTargetPath(dir: string, basename: string): string {
  const parsed = path.parse(basename);
  let candidate = path.join(dir, basename);
  let index = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name}-${index}${parsed.ext}`);
    index += 1;
  }
  return candidate;
}

function copyImageToWorkspace(source: string, workspaceDir: string): string | null {
  try {
    const targetDir = path.join(workspaceDir, WORKSPACE_GENERATED_DIR);
    fs.mkdirSync(targetDir, { recursive: true });
    const target = uniqueTargetPath(targetDir, path.basename(source));
    fs.copyFileSync(source, target);
    return relativeToWorkspace(workspaceDir, target);
  } catch (err) {
    logger.warn({ err, source, workspaceDir }, 'Failed to copy Codex generated image into workspace');
    return null;
  }
}

function findMatchingWorkspaceImage(
  source: string,
  workspaceDir: string,
  candidates: string[],
): string | null {
  let sourceStat: fs.Stats;
  try {
    sourceStat = fs.statSync(source);
  } catch {
    return null;
  }
  const sourceHash = fileHash(source);
  if (!sourceHash) return null;

  for (const relative of candidates) {
    const absolute = path.resolve(workspaceDir, relative);
    try {
      const stat = fs.statSync(absolute);
      if (!stat.isFile() || stat.size !== sourceStat.size) continue;
      if (fileHash(absolute) === sourceHash) return relative;
    } catch {
      // ignore missing workspace refs
    }
  }
  return null;
}

function existingWorkspaceImageRefs(text: string, workspaceDir: string): string[] {
  return Array.from(new Set(extractMarkdownImageRefs(text)))
    .map((ref) => normalizeWorkspacePath(ref, workspaceDir))
    .filter((ref): ref is string => !!ref);
}

function collectRecentWorkspaceImageRefs(startMs: number, workspaceDir: string): string[] {
  return walkFiles(workspaceDir)
    .filter((file) => !file.split(path.sep).includes('.git'))
    .filter((file) => isImagePath(file))
    .filter((file) => {
      try {
        return fs.statSync(file).mtimeMs >= startMs - 2000;
      } catch {
        return false;
      }
    })
    .map((file) => relativeToWorkspace(workspaceDir, file))
    .filter((ref): ref is string => !!ref);
}

function replaceAllLiteral(text: string, from: string, to: string): string {
  return text.split(from).join(to);
}

function normalizeWorkspaceImageReferences(text: string, workspaceDir: string): string {
  let next = text;
  const escapedWorkspace = workspaceDir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const absoluteRe = new RegExp(
    `${escapedWorkspace}[^\\s'"<>)]*\\.(?:png|jpe?g|webp|gif|bmp|ico)`,
    'gi',
  );
  for (const match of Array.from(new Set(Array.from(next.matchAll(absoluteRe), (m) => m[0])))) {
    const relative = normalizeWorkspacePath(match, workspaceDir);
    if (relative) next = replaceAllLiteral(next, match, relative);
  }

  const mountedRe = /\/workspace\/group\/[^\s'"<>)]*\.(?:png|jpe?g|webp|gif|bmp|ico)/gi;
  for (const match of Array.from(new Set(Array.from(next.matchAll(mountedRe), (m) => m[0])))) {
    const relative = normalizeWorkspacePath(match, workspaceDir);
    if (relative) next = replaceAllLiteral(next, match, relative);
  }
  return next;
}

function convertImageLinksToImages(text: string): string {
  return text.replace(/(?<!!)\[([^\]]*)]\(([^)]+)\)/g, (match, label, href) => {
    const cleaned = cleanMarkdownHref(href);
    if (!isImagePath(cleaned)) return match;
    return `![${label || path.basename(cleaned)}](${href})`;
  });
}

function hasMarkdownImageFor(text: string, ref: string): boolean {
  const normalized = ref.replace(/\\/g, '/');
  return extractMarkdownImageRefs(text).some((candidate) => {
    const clean = cleanMarkdownHref(candidate).replace(/\\/g, '/');
    return clean === normalized || clean.endsWith(`/${normalized}`);
  });
}

export function prepareCodexImageArtifacts(
  finalMessage: string,
  startMs: number,
  workspaceDir: string,
): string {
  const workspaceRefs = Array.from(
    new Set([
      ...existingWorkspaceImageRefs(finalMessage, workspaceDir),
      ...collectRecentWorkspaceImageRefs(startMs, workspaceDir),
    ]),
  );
  const generatedPaths = Array.from(
    new Set([
      ...extractAbsoluteGeneratedImagePaths(finalMessage),
      ...collectNewGeneratedImages(startMs),
    ]),
  ).filter((file) => fs.existsSync(file) && isImagePath(file));

  let nextMessage = finalMessage;
  const displayRefs = new Set<string>(workspaceRefs);
  nextMessage = normalizeWorkspaceImageReferences(nextMessage, workspaceDir);

  for (const source of generatedPaths) {
    const existingRef = findMatchingWorkspaceImage(source, workspaceDir, workspaceRefs);
    const ref = existingRef || copyImageToWorkspace(source, workspaceDir);
    if (!ref) continue;
    displayRefs.add(ref);
    nextMessage = replaceAllLiteral(nextMessage, source, ref);
  }

  nextMessage = convertImageLinksToImages(nextMessage);

  const missingImages = Array.from(displayRefs).filter(
    (ref) => !hasMarkdownImageFor(nextMessage, ref),
  );
  if (missingImages.length > 0) {
    const gallery = missingImages
      .map((ref) => `![${path.basename(ref)}](${ref})`)
      .join('\n\n');
    nextMessage = `${nextMessage.trimEnd()}\n\n${gallery}`;
  }

  return nextMessage;
}
