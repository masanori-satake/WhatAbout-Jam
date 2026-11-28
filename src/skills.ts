// Bundled Skills install / update. The Skills ship inside the extension and
// are deployed into the workspace at .agents/skills/<name>/. A manifest at
// .jam/skills-manifest.json records the deployed version and file hashes so
// an extension update can refresh unmodified Skills automatically, and ask
// before overwriting Skills the user edited.

import * as crypto from 'node:crypto';
import * as vscode from 'vscode';

export const SKILL_NAMES = ['whatabout-send', 'whatabout-return'] as const;

interface Manifest {
  version: string;
  files: Record<string, string>; // workspace-relative path -> sha256
}

function hash(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function manifestUri(root: vscode.Uri): vscode.Uri {
  return vscode.Uri.joinPath(root, '.jam', 'skills-manifest.json');
}

async function readManifest(root: vscode.Uri): Promise<Manifest | null> {
  try {
    const bytes = await vscode.workspace.fs.readFile(manifestUri(root));
    return JSON.parse(Buffer.from(bytes).toString('utf8')) as Manifest;
  } catch {
    return null;
  }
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
        rel: `.agents/skills/${name}/${file}`,
        content: Buffer.from(bytes).toString('utf8'),
      });
    }
  }
  return out;
}

/** Deploy (or overwrite) the bundled Skills. Returns the deployed version. */
export async function deploySkills(
  root: vscode.Uri,
  extensionUri: vscode.Uri,
  version: string,
): Promise<void> {
  const files = await listBundled(extensionUri);
  const manifest: Manifest = { version, files: {} };
  for (const f of files) {
    const target = vscode.Uri.joinPath(root, ...f.rel.split('/'));
    await vscode.workspace.fs.writeFile(
      target,
      Buffer.from(f.content, 'utf8'),
    );
    manifest.files[f.rel] = hash(f.content);
  }
  await vscode.workspace.fs.writeFile(
    manifestUri(root),
    Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'),
  );
}

export type SkillsState =
  | { kind: 'notInstalled' }
  | { kind: 'current' }
  | { kind: 'updateAvailable'; modified: boolean };

export async function checkSkills(
  root: vscode.Uri,
  bundledVersion: string,
): Promise<SkillsState> {
  const manifest = await readManifest(root);
  if (!manifest) return { kind: 'notInstalled' };
  if (manifest.version === bundledVersion) return { kind: 'current' };
  // Bundled version differs: check whether deployed files were user-edited.
  let modified = false;
  for (const [rel, expected] of Object.entries(manifest.files)) {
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
  return { kind: 'updateAvailable', modified };
}
