// Bundled Skills install / update. The Skills ship inside the extension and
// are deployed into the user's personal skill folders:
//   ~/.agents/skills/<name>/   (GitHub Copilot)
//   ~/.kiro/skills/<name>/     (Kiro)
// Personal deployment means the Skills work in every workspace and are
// updated in exactly one place. A manifest in each skills root
// (.whatabout-jam-manifest.json) records the deployed version and file
// hashes so an extension update can refresh unmodified Skills
// automatically, and ask before overwriting Skills the user edited.
//
// Up to 1.0.x the Skills were deployed into each workspace instead
// (.agents/skills/ under the workspace root, manifest at
// .whatabout/skills-manifest.json). An unmodified legacy workspace
// deployment is
// removed once the personal deployment is in place, so a stale copy can
// never shadow the personal one.

import * as crypto from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { deploymentChangesFiles } from './skillsPlan';
import { WORK_DIR } from './workdir';

export const SKILL_NAMES = ['whatabout-send', 'whatabout-return'] as const;

interface Manifest {
  version: string;
  files: Record<string, string>; // skills-root-relative path -> sha256
}

const MANIFEST_NAME = '.whatabout-jam-manifest.json';

function hash(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The personal skill folders the supported agents read. */
export function personalSkillsRoots(): vscode.Uri[] {
  const home = os.homedir();
  return [
    vscode.Uri.file(path.join(home, '.agents', 'skills')),
    vscode.Uri.file(path.join(home, '.kiro', 'skills')),
  ];
}

function manifestUri(skillsRoot: vscode.Uri): vscode.Uri {
  return vscode.Uri.joinPath(skillsRoot, MANIFEST_NAME);
}

async function readManifest(
  skillsRoot: vscode.Uri,
): Promise<Manifest | null> {
  try {
    const bytes = await vscode.workspace.fs.readFile(manifestUri(skillsRoot));
    const parsed = JSON.parse(Buffer.from(bytes).toString('utf8')) as unknown;
    if (typeof parsed !== 'object' || parsed === null) return null;
    const m = parsed as Record<string, unknown>;
    if (typeof m.version !== 'string') return null;
    if (typeof m.files !== 'object' || m.files === null) return null;
    for (const v of Object.values(m.files)) {
      if (typeof v !== 'string') return null;
    }
    return { version: m.version, files: m.files as Record<string, string> };
  } catch {
    return null;
  }
}

/** Manifest file lists are data, not truth: a manifest planted in a
 * cloned workspace (legacy format) or in a skills folder could name
 * paths outside the deployment. Only plain relative paths with no
 * traversal segments are ever read or deleted. */
function isSafeSkillRel(rel: string): boolean {
  if (!rel || rel.includes('\\') || rel.startsWith('/')) return false;
  return rel
    .split('/')
    .every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

async function listBundled(
  extensionUri: vscode.Uri,
): Promise<{ rel: string; content: string }[]> {
  const out: { rel: string; content: string }[] = [];
  for (const name of SKILL_NAMES) {
    const dir = vscode.Uri.joinPath(extensionUri, 'skills', name);
    const entries = await vscode.workspace.fs.readDirectory(dir);
    for (const [file, type] of entries) {
      if (type !== vscode.FileType.File) continue;
      const bytes = await vscode.workspace.fs.readFile(
        vscode.Uri.joinPath(dir, file),
      );
      out.push({
        rel: `${name}/${file}`,
        content: Buffer.from(bytes).toString('utf8'),
      });
    }
  }
  return out;
}

async function deployToRoot(
  skillsRoot: vscode.Uri,
  extensionUri: vscode.Uri,
  version: string,
): Promise<boolean> {
  const files = await listBundled(extensionUri);
  // Read what is already deployed before writing, so the caller can
  // tell whether this deployment actually changed any Skill file.
  // Every file is still (re)written below, exactly as before.
  const existing = new Map<string, string | null>();
  for (const f of files) {
    const target = vscode.Uri.joinPath(skillsRoot, ...f.rel.split('/'));
    try {
      const bytes = await vscode.workspace.fs.readFile(target);
      existing.set(f.rel, Buffer.from(bytes).toString('utf8'));
    } catch {
      existing.set(f.rel, null);
    }
  }
  const changed = deploymentChangesFiles(files, existing);
  const manifest: Manifest = { version, files: {} };
  for (const f of files) {
    const target = vscode.Uri.joinPath(skillsRoot, ...f.rel.split('/'));
    await vscode.workspace.fs.writeFile(
      target,
      Buffer.from(f.content, 'utf8'),
    );
    manifest.files[f.rel] = hash(f.content);
  }
  await vscode.workspace.fs.writeFile(
    manifestUri(skillsRoot),
    Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
  );
  return changed;
}

/**
 * Deploy (or overwrite) the bundled Skills in every personal root.
 * Returns true when the deployment actually changed at least one
 * Skill file in at least one root (a fresh install, or new content);
 * false when everything deployed was already byte-identical.
 */
export async function deploySkills(
  extensionUri: vscode.Uri,
  version: string,
): Promise<boolean> {
  let changed = false;
  for (const root of personalSkillsRoots()) {
    if (await deployToRoot(root, extensionUri, version)) changed = true;
  }
  return changed;
}

export type SkillsState =
  | { kind: 'notInstalled' }
  | { kind: 'current' }
  | { kind: 'updateAvailable'; modified: boolean };

export async function checkSkills(
  bundledVersion: string,
): Promise<SkillsState> {
  let anyManifest = false;
  let needsDeploy = false;
  let modified = false;
  for (const root of personalSkillsRoots()) {
    const manifest = await readManifest(root);
    if (!manifest) {
      needsDeploy = true;
      continue;
    }
    anyManifest = true;
    if (manifest.version !== bundledVersion) needsDeploy = true;
    for (const [rel, expected] of Object.entries(manifest.files)) {
      if (!isSafeSkillRel(rel)) {
        modified = true;
        break;
      }
      try {
        const bytes = await vscode.workspace.fs.readFile(
          vscode.Uri.joinPath(root, ...rel.split('/')),
        );
        if (hash(Buffer.from(bytes).toString('utf8')) !== expected) {
          modified = true;
          break;
        }
      } catch {
        modified = true;
        break;
      }
    }
    if (modified) break;
  }
  if (!anyManifest) return { kind: 'notInstalled' };
  if (needsDeploy) return { kind: 'updateAvailable', modified };
  return { kind: 'current' };
}

/**
 * Remove the deployed Skills from every personal root. VS Code gives
 * extensions no uninstall hook, so this is the manual pre-uninstall
 * cleanup. Only files that are verifiably ours are deleted (hash match
 * against the deployment manifest or the bundled copy); edited files are
 * kept and reported unless `force` is set. Other people's skills in the
 * same folders are never touched.
 */
export async function removeSkills(
  extensionUri: vscode.Uri,
  force: boolean,
): Promise<{ deleted: number; keptModified: string[] }> {
  const bundled = await listBundled(extensionUri);
  const bundledHash = new Map(
    bundled.map((f) => [f.rel, hash(f.content)] as const),
  );
  let deleted = 0;
  const keptModified: string[] = [];
  for (const root of personalSkillsRoots()) {
    const manifest = await readManifest(root);
    let allRemoved = true;
    for (const name of SKILL_NAMES) {
      const rels = new Set(
        [...bundledHash.keys(), ...Object.keys(manifest?.files ?? {})].filter(
          (r) => r.startsWith(`${name}/`),
        ),
      );
      for (const rel of rels) {
        if (!isSafeSkillRel(rel)) continue;
        const uri = vscode.Uri.joinPath(root, ...rel.split('/'));
        let content: string;
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          content = Buffer.from(bytes).toString('utf8');
        } catch {
          continue;
        }
        const ours =
          manifest?.files[rel] === hash(content) ||
          bundledHash.get(rel) === hash(content);
        if (!ours && !force) {
          keptModified.push(rel);
          allRemoved = false;
          continue;
        }
        await vscode.workspace.fs.delete(uri);
        deleted += 1;
      }
      try {
        await vscode.workspace.fs.delete(
          vscode.Uri.joinPath(root, name),
          { recursive: false },
        );
      } catch {
        // Not empty or already gone; leave it.
      }
    }
    if (allRemoved) {
      try {
        await vscode.workspace.fs.delete(manifestUri(root));
      } catch {
        // Already gone.
      }
    }
  }
  return { deleted, keptModified };
}

// --- Legacy per-workspace deployment (<= 1.0.x) ---

function legacyManifestUri(wsRoot: vscode.Uri): vscode.Uri {
  return vscode.Uri.joinPath(wsRoot, WORK_DIR, 'skills-manifest.json');
}

export type LegacyState = 'none' | 'unmodified' | 'modified';

export async function checkLegacyWorkspaceSkills(
  wsRoot: vscode.Uri,
): Promise<LegacyState> {
  let manifest: Manifest | null = null;
  try {
    const bytes = await vscode.workspace.fs.readFile(
      legacyManifestUri(wsRoot),
    );
    manifest = JSON.parse(Buffer.from(bytes).toString('utf8')) as Manifest;
  } catch {
    return 'none';
  }
  for (const [rel, expected] of Object.entries(manifest.files)) {
    if (!isSafeSkillRel(rel)) return 'modified';
    try {
      const bytes = await vscode.workspace.fs.readFile(
        vscode.Uri.joinPath(wsRoot, ...rel.split('/')),
      );
      if (hash(Buffer.from(bytes).toString('utf8')) !== expected) {
        return 'modified';
      }
    } catch {
      return 'modified';
    }
  }
  return 'unmodified';
}

/** Remove a legacy workspace deployment. Call only when it is unmodified. */
export async function removeLegacyWorkspaceSkills(
  wsRoot: vscode.Uri,
): Promise<void> {
  let manifest: Manifest | null = null;
  try {
    const bytes = await vscode.workspace.fs.readFile(
      legacyManifestUri(wsRoot),
    );
    manifest = JSON.parse(Buffer.from(bytes).toString('utf8')) as Manifest;
  } catch {
    return;
  }
  for (const rel of Object.keys(manifest.files)) {
    if (!isSafeSkillRel(rel)) continue;
    try {
      await vscode.workspace.fs.delete(
        vscode.Uri.joinPath(wsRoot, ...rel.split('/')),
      );
    } catch {
      // Already gone; keep going.
    }
  }
  for (const name of SKILL_NAMES) {
    try {
      await vscode.workspace.fs.delete(
        vscode.Uri.joinPath(wsRoot, '.agents', 'skills', name),
        { recursive: false },
      );
    } catch {
      // Not empty or already gone; leave it.
    }
  }
  try {
    await vscode.workspace.fs.delete(legacyManifestUri(wsRoot));
  } catch {
    // Already gone.
  }
}
