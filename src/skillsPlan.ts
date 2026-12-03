/**
 * Whether deploying `files` over what is already on disk would change
 * any Skill file. `existing` maps a skills-root-relative path to its
 * current content, or null when the file is not there.
 *
 * Only the Skill files themselves count: the deployment manifest is
 * bookkeeping, so its version field changing on its own (an extension
 * update that ships identical Skills) is no reason to ask the user for
 * a reload — agents never read the manifest.
 */
export function deploymentChangesFiles(
  files: readonly { rel: string; content: string }[],
  existing: ReadonlyMap<string, string | null>,
): boolean {
  return files.some((f) => existing.get(f.rel) !== f.content);
}
