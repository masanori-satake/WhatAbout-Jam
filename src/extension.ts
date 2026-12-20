import * as vscode from 'vscode';
import { checkFulfilment, relocate } from './anchor';
import { ComposerProvider } from './composer';
import { t } from './i18n';
import { anchorFromLines } from './pins';
import { parsePinsJson, sessionFromDocument, toPinsJson } from './exchange';
import {
  applyAiFinishes,
  emptySession,
  ensureLabel,
  isSafeRelativePath,
  mergeAiPins,
  mergeDiskSession,
  nextPinId,
  pruneLabels,
  startLabel,
  type Pin,
  type Session,
  PinAnchor,
} from './pins';
import { parseSheet, toSheet } from './sheet';
import { WORK_DIR } from './workdir';
import {
  checkLegacyWorkspaceSkills,
  checkSkills,
  deploySkills,
  removeLegacyWorkspaceSkills,
  removeSkills,
} from './skills';

const LABEL_COLORS = [
  '#e06c60', '#61afef', '#98c379', '#e5c07b', '#c678dd',
  '#56b6c2', '#d19a66', '#abb2bf', '#7f9e6e', '#b56576',
];

interface StoredState {
  session: Session;
}

let session: Session = emptySession();
/** Labels created during this session: protected from pruning while
 * they hold no pin yet, so the composer can create labels first and
 * pin afterwards. The protection lapses at restart (restore prunes). */
const protectedLabels = new Set<string>();
let unreadLines: string[] = [];
let tree: PinTreeProvider;
let treeView: vscode.TreeView<TreeNode>;
let eolDecorationType: vscode.TextEditorDecorationType;
let composer: ComposerProvider;

interface SelectionSnapshot {
  file: string;
  startLine: number;
  endLine: number;
  anchor: PinAnchor;
}
let lastSnapshot: SelectionSnapshot | null = null;

/** Selection events fire on every cursor move; splitting the whole
 * document each time just to slice out the anchor range is wasteful
 * in large files. Cache the split lines per (uri, version): cursor
 * moves within an unedited document reuse them. */
let snapshotLines: { uri: string; version: number; lines: string[] } | null =
  null;

function documentLines(doc: vscode.TextDocument): string[] {
  const key = doc.uri.toString();
  if (
    snapshotLines &&
    snapshotLines.uri === key &&
    snapshotLines.version === doc.version
  ) {
    return snapshotLines.lines;
  }
  const lines = doc.getText().split('\n');
  snapshotLines = { uri: key, version: doc.version, lines };
  return lines;
}

function updateSnapshot(editor: vscode.TextEditor | undefined): void {
  if (!editor || editor.document.uri.scheme !== 'file') {
    lastSnapshot = null;
    composer?.setSelection(null);
    return;
  }
  const doc = editor.document;
  const rel = vscode.workspace.asRelativePath(doc.uri, false);
  if (rel.startsWith('..') || rel === doc.uri.fsPath) {
    lastSnapshot = null;
    composer?.setSelection(null);
    return;
  }
  const sel = editor.selection;
  const startLine = sel.start.line + 1;
  const endLine = sel.end.line + 1;
  const lines = documentLines(doc);
  lastSnapshot = {
    file: rel,
    startLine,
    endLine,
    anchor: anchorFromLines(lines, startLine, endLine),
  };
  composer?.setSelection(
    `${rel}:${startLine}` + (endLine > startLine ? `-${endLine}` : ''),
  );
}

async function addPinFromComposer(
  labelIds: string[],
  newLabelName: string,
  note: string,
): Promise<string | null> {
  if (!wsRoot()) return t('composer.needWorkspace');
  if (!lastSnapshot) return t('composer.noSelection');
  // Only labels that exist in the session: a pin under an unknown
  // label would be an orphan the tree never lists.
  const targets = [...new Set(labelIds)].filter((id) =>
    session.labels.some((l) => l.id === id),
  );
  if (newLabelName) {
    const id = startLabel(session, newLabelName);
    protectedLabels.add(id);
    targets.push(id);
  }
  if (!targets.length) return t('composer.needLabel');
  // One pin per selected label: the same location can belong to several
  // groupings at once (e.g. A: wording worries, B: logic worries).
  for (const label of targets) {
    const pin: Pin = {
      id: nextPinId(session, label),
      label,
      file: lastSnapshot.file,
      startLine: lastSnapshot.startLine,
      endLine: lastSnapshot.endLine,
      note,
      status: 'open',
      source: 'user',
      round: session.round,
      seen: true,
      anchor: lastSnapshot.anchor,
    };
    session.pins.push(pin);
  }
  await persist();
  tree.refresh();
  refreshDecorations();
  composer?.setLabels(session.labels);
  return null;
}
/** Create a label from the composer, before any pin exists for it.
 * The label is protected from pruning for the rest of this session,
 * appears in the Pins view with a 0 count (so it can be deleted if
 * created by mistake), and is selected in the composer. */
async function createLabelFromComposer(
  name: string,
): Promise<string | null> {
  if (!wsRoot()) return t('composer.needWorkspace');
  const id = startLabel(session, name);
  protectedLabels.add(id);
  await persist();
  tree.refresh();
  composer?.setLabels(session.labels);
  composer?.notifyLabelCreated(id);
  return null;
}
let output: vscode.OutputChannel;
const decorationTypes = new Map<string, vscode.TextEditorDecorationType>();

function wsRoot(): vscode.Uri | undefined {
  return vscode.workspace.workspaceFolders?.[0]?.uri;
}

function workUri(...parts: string[]): vscode.Uri | undefined {
  const root = wsRoot();
  return root ? vscode.Uri.joinPath(root, WORK_DIR, ...parts) : undefined;
}

/** Files the extension reads whole: the .whatabout exchange files and the
 * pinned source files (for anchors). None of them is ever
 * legitimately huge; refuse oversize reads instead of loading an
 * unbounded file into memory because a pin or a return file named
 * it. */
const MAX_READ_BYTES = 10 * 1024 * 1024;

async function readText(
  uri: vscode.Uri,
  maxBytes = MAX_READ_BYTES,
): Promise<string | null> {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    if (stat.size > maxBytes) return null;
    const bytes = await vscode.workspace.fs.readFile(uri);
    return Buffer.from(bytes).toString('utf8');
  } catch {
    return null;
  }
}

/** Whether the file exists but is too large for readText. */
async function isOversize(uri: vscode.Uri): Promise<boolean> {
  try {
    return (await vscode.workspace.fs.stat(uri)).size > MAX_READ_BYTES;
  } catch {
    return false;
  }
}

const WORK_GITIGNORE =
  '# WhatAbout-Jam working files. Delete this file if you want to track your pins in git.\n*\n';

/** Keep the working folder out of the project's git status: drop a
 * .gitignore inside it that ignores everything there. Written once;
 * a user's own version is never overwritten. The workspace root
 * .gitignore is never touched. */
async function ensureWorkGitignore(): Promise<void> {
  const uri = workUri('.gitignore');
  if (!uri) return;
  if ((await readText(uri)) !== null) return;
  await vscode.workspace.fs.writeFile(
    uri,
    Buffer.from(WORK_GITIGNORE, 'utf8'),
  );
}

/** The newest pins.json content this instance has written itself or
 * already folded in from disk. Two editor instances can hold the same
 * board (VS Code and Kiro on one workspace); comparing against this
 * keeps merges idempotent and the pins.json watcher from reacting to
 * this instance's own writes. */
let lastPinsJsonText: string | null = null;

function refreshBoardViews(): void {
  tree.refresh();
  updateBadge();
  refreshDecorations();
  composer?.setLabels(session.labels);
}

/** Fold whatever another instance saved into the live session.
 * Returns true when the session changed. */
function foldDiskPins(text: string): boolean {
  const doc = parsePinsJson(text);
  if (
    doc.pins.length === 0 &&
    doc.labels.length === 0 &&
    doc.deletedIds.length === 0
  ) {
    return false; // Not a board state (yet) — a torn write, most likely.
  }
  const merged = mergeDiskSession(session, sessionFromDocument(doc));
  if (!merged.changed) return false;
  pruneLabels(session, protectedLabels);
  refreshBoardViews();
  return true;
}

let persistQueue: Promise<void> = Promise.resolve();

async function persist(): Promise<void> {
  // Serialize within this host: persistNow re-reads the file, and two
  // overlapping read-fold-write cycles must not interleave. The caller
  // gets the real promise — a failed save must surface, or callers
  // would consume return files whose pins were never written. Only
  // the queue itself recovers silently, so one failure does not jam
  // every later save.
  const pending = persistQueue.then(() => persistNow());
  persistQueue = pending.catch(() => {});
  return pending;
}

async function persistNow(): Promise<void> {
  const jsonUri = workUri('pins.json');
  const sheetUri = workUri('session.md');
  if (!jsonUri || !sheetUri) return;
  await ensureWorkGitignore();
  // Fold the other instance's latest save in before writing, or this
  // whole-file overwrite would silently erase its pins. The queue
  // above serialises only this host, so verify after writing: if the
  // file changed under us (the other instance saved in between), fold
  // its state in and write again. A bounded number of rounds; the
  // pins.json watcher keeps healing afterwards regardless.
  for (let attempt = 0; attempt < 3; attempt++) {
    const diskText = await readText(jsonUri);
    if (diskText && diskText !== lastPinsJsonText) {
      foldDiskPins(diskText);
      lastPinsJsonText = diskText;
    }
    const json = toPinsJson(session);
    if (diskText !== null && json === diskText) break;
    await vscode.workspace.fs.writeFile(jsonUri, Buffer.from(json, 'utf8'));
    lastPinsJsonText = json;
    const verify = await readText(jsonUri);
    if (verify === json) break;
    if (verify) {
      foldDiskPins(verify);
      lastPinsJsonText = verify;
    }
  }
  // The sheet is derived state: rewrite it even when pins.json was
  // already current, so a sheet left stale by an earlier partial
  // failure repairs itself on the next save.
  await vscode.workspace.fs.writeFile(
    sheetUri,
    Buffer.from(toSheet(session, session.pins), 'utf8'),
  );
}

async function restore(): Promise<void> {
  const jsonUri = workUri('pins.json');
  if (jsonUri) {
    const text = await readText(jsonUri);
    if (text) {
      const doc = parsePinsJson(text);
      if (doc.pins.length > 0 || doc.labels.length > 0) {
        session = sessionFromDocument(doc);
        lastPinsJsonText = text;
        // Startup tidy: labels left pin-less by a previous session go
        // away here. Labels created in this session are protected
        // (see protectedLabels) until they gain a pin.
        pruneLabels(session);
        return;
      }
    }
  }
  // Legacy 0.1 state file.
  const stateUri = workUri('session.json');
  if (!stateUri) return;
  const text = await readText(stateUri);
  if (!text) return;
  try {
    const state = JSON.parse(text) as StoredState;
    const s = state.session;
    if (
      s &&
      Array.isArray(s.pins) &&
      Array.isArray(s.labels) &&
      Array.isArray(s.deletedIds)
    ) {
      // The legacy file predates the validating JSON parser; take
      // only pins that pass the same checks, so a corrupt or edited
      // file cannot smuggle in shapes the rest of the code does not
      // expect (non-array labels alone would break rendering).
      const pins = s.pins.filter(
        (p): p is Pin =>
          typeof p === 'object' &&
          p !== null &&
          typeof (p as Pin).id === 'string' &&
          /^[A-Z]+\d+$/.test((p as Pin).id) &&
          typeof (p as Pin).file === 'string' &&
          isSafeRelativePath((p as Pin).file),
      );
      session = {
        title: typeof s.title === 'string' ? s.title : 'Jam session',
        labels: s.labels.filter(
          (l): l is { id: string; name: string } =>
            typeof l === 'object' &&
            l !== null &&
            typeof (l as { id: unknown }).id === 'string' &&
            /^[A-Z]+$/.test((l as { id: string }).id),
        ),
        pins,
        currentLabel: '',
        round:
          typeof s.round === 'number' && Number.isInteger(s.round) && s.round >= 1
            ? s.round
            : 1,
        deletedIds: s.deletedIds.filter(
          (id): id is string =>
            typeof id === 'string' && /^[A-Z]+\d+$/.test(id),
        ),
      };
      for (const pin of session.pins) {
        if (typeof pin.round !== 'number') pin.round = 1;
        if (typeof pin.seen !== 'boolean') pin.seen = pin.source !== 'ai';
      }
      pruneLabels(session);
    }
  } catch {
    // Corrupt state file: start fresh rather than failing activation.
  }
}

/** Fill a parsed pin's anchor from the actual file, and relocate it. */
async function hydratePin(pin: Pin): Promise<void> {
  const root = wsRoot();
  if (!root) return;
  const uri = vscode.Uri.joinPath(root, ...pin.file.split('/'));
  const text = await readText(uri);
  if (text === null) {
    // A file too large to read whole is not "lost": keep the pin at
    // its recorded lines, just without an anchor to relocate by.
    if (await isOversize(uri)) return;
    pin.status = 'lost';
    return;
  }
  const lines = text.split('\n');
  const start = Math.max(1, Math.min(pin.startLine, lines.length));
  const end = Math.max(start, Math.min(pin.endLine, lines.length));
  pin.startLine = start;
  pin.endLine = end;
  pin.anchor = {
    text: lines.slice(start - 1, end).join('\n'),
    before: start > 1 ? lines[start - 2] : '',
    after: end < lines.length ? lines[end] : '',
  };
}

/** Re-run anchor relocation for every open pin in the given document.
 * Runs on every edit, so it stays lean: the document text is taken
 * once for all pins, and an edit to a file no pin points at costs
 * nothing (decorations are model-tracked and need no refresh then).
 * `refreshIfIdle` keeps the open-document path refreshing as before. */
async function relocateDocument(
  doc: vscode.TextDocument,
  refreshIfIdle = true,
): Promise<void> {
  const root = wsRoot();
  if (!root) return;
  const rel = vscode.workspace.asRelativePath(doc.uri, false);
  const relevant = session.pins.some(
    (p) => p.file === rel && p.status !== 'resolved',
  );
  if (!relevant) {
    if (refreshIfIdle) refreshDecorations();
    return;
  }
  const text = doc.getText();
  let changed = false;
  for (const pin of session.pins) {
    if (pin.file !== rel || pin.status === 'resolved') continue;
    if (!pin.anchor.text) continue;
    const found = relocate(pin, text);
    if (found) {
      if (found.startLine !== pin.startLine || found.endLine !== pin.endLine) {
        pin.startLine = found.startLine;
        pin.endLine = found.endLine;
        changed = true;
      }
      if (pin.status === 'lost') {
        pin.status = 'open';
        changed = true;
      }
    } else if (pin.proposal && checkFulfilment(pin, text)) {
      // The pinned text is gone *as proposed* — the pin's work is
      // done, so it resolves itself instead of going lost. Detection
      // only: the extension never applies a proposal.
      pin.status = 'resolved';
      pin.resolvedBy = 'proposal';
      changed = true;
    } else if (pin.status !== 'lost') {
      pin.status = 'lost';
      changed = true;
    }
  }
  if (changed) {
    await persist();
    tree.refresh();
  }
  refreshDecorations();
}

function gutterIcon(label: string, color: string): vscode.Uri {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16">` +
    `<rect x="1" y="1" width="14" height="14" rx="3" fill="${color}"/>` +
    `<text x="8" y="12" font-size="10" font-family="sans-serif" ` +
    `fill="#ffffff" text-anchor="middle">${label}</text></svg>`;
  return vscode.Uri.parse(
    `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
  );
}

function labelColor(label: string): string {
  const idx =
    session.labels.findIndex((l) => l.id === label) % LABEL_COLORS.length;
  return LABEL_COLORS[Math.max(0, idx)];
}

function decorationFor(label: string): vscode.TextEditorDecorationType {
  let dt = decorationTypes.get(label);
  if (!dt) {
    const color = labelColor(label);
    dt = vscode.window.createTextEditorDecorationType({
      backgroundColor: new vscode.ThemeColor('editor.wordHighlightBackground'),
      borderColor: color,
      borderStyle: 'solid',
      borderWidth: '0 0 0 2px',
      gutterIconPath: gutterIcon(label, color),
      gutterIconSize: 'contain',
      overviewRulerColor: color,
      overviewRulerLane: vscode.OverviewRulerLane.Right,
    });
    decorationTypes.set(label, dt);
  }
  return dt;
}

function refreshDecorations(): void {
  for (const editor of vscode.window.visibleTextEditors) {
    const rel = vscode.workspace.asRelativePath(editor.document.uri, false);
    const filePins = session.pins.filter(
      (p) => p.file === rel && p.status === 'open',
    );
    const byLabel = new Map<string, vscode.DecorationOptions[]>();
    for (const pin of filePins) {
      const range = new vscode.Range(
        pin.startLine - 1,
        0,
        pin.endLine - 1,
        editor.document.lineAt(
          Math.min(pin.endLine - 1, editor.document.lineCount - 1),
        ).text.length,
      );
      // The hover carries the pin's actions, so judging a pin never
      // requires leaving the editor for the Pins view: read the note,
      // then resolve or delete right here on the whiteboard.
      const hover = new vscode.MarkdownString(
        `**${pin.id}** · ${pin.source === 'ai' ? 'AI' : 'You'} · round ${pin.round}` +
          (pin.note ? `

${escapeMarkdown(pin.note)}` : ''),
      );
      // A proposal is the machine-readable half of the pin: show what
      // the AI suggests, so the user can judge it on the spot. Carrying
      // it out (by hand) resolves the pin automatically.
      if (pin.proposal?.kind === 'delete') {
        hover.appendMarkdown(`\n\n${t('hover.proposalDelete')}`);
      } else if (pin.proposal?.kind === 'replace') {
        hover.appendMarkdown(`\n\n${t('hover.proposalReplace')}`);
        // Not appendCodeblock: its fixed ``` fence lets proposal
        // text containing ``` break out and inject raw Markdown
        // (links, remote images) into the hover — the same hole
        // escapeMarkdown closes for notes. Use a fence longer than
        // any backtick run in the text.
        const longest = Math.max(
          0,
          ...[...pin.proposal.text.matchAll(/`+/g)].map((m) => m[0].length),
        );
        const fence = '`'.repeat(Math.max(3, longest + 1));
        hover.appendMarkdown(`\n\n${fence}\n${pin.proposal.text}\n${fence}`);
      }
      hover.isTrusted = {
        enabledCommands: ['whatabout.resolvePin', 'whatabout.deletePin'],
      };
      const hoverArgs = encodeURIComponent(JSON.stringify([pin.id]));
      hover.appendMarkdown(
        `\n\n[${t('hover.resolve')}](command:whatabout.resolvePin?${hoverArgs})` +
          ` · [${t('hover.delete')}](command:whatabout.deletePin?${hoverArgs})`,
      );
      const opt: vscode.DecorationOptions = { range, hoverMessage: hover };
      const list = byLabel.get(pin.label) ?? [];
      list.push(opt);
      byLabel.set(pin.label, list);
    }
    // Cover every decoration type ever created, not just the current
    // labels: a pruned label (or a cleared session) otherwise never gets
    // setDecorations(..., []) and its badges stay on screen until the
    // editor is recreated (e.g. by switching tabs).
    const knownLabels = new Set<string>([
      ...session.labels.map((l) => l.id),
      ...decorationTypes.keys(),
    ]);
    for (const labelId of knownLabels) {
      const type = decorationTypes.get(labelId) ?? decorationFor(labelId);
      editor.setDecorations(type, byLabel.get(labelId) ?? []);
    }
    // End-of-line chips: every label pinned on a line, as text. Unlike
    // gutter icons (one per line), these stack, so an AI pin on a line
    // that already carries a user pin stays visible. (Built in the
    // same pass over this file's pins as the highlights above.)
    if (eolDecorationType) {
      const byLine = new Map<number, Pin[]>();
      for (const pin of filePins) {
        const list = byLine.get(pin.startLine) ?? [];
        list.push(pin);
        byLine.set(pin.startLine, list);
      }
      const chips: vscode.DecorationOptions[] = [];
      for (const [line, pinsOnLine] of byLine) {
        const lineIdx = Math.min(line - 1, editor.document.lineCount - 1);
        const end = editor.document.lineAt(lineIdx).range.end;
        const labels = [...new Set(pinsOnLine.map((p) => p.label))];
        const freshest = pinsOnLine[pinsOnLine.length - 1];
        const hasUnseen = pinsOnLine.some((p) => !p.seen);
        chips.push({
          range: new vscode.Range(end, end),
          renderOptions: {
            after: {
              contentText:
                '  ' +
                labels.map((l) => `[${l}]`).join(' ') +
                (hasUnseen ? ' ●' : ''),
              color: labelColor(freshest.label),
              fontStyle: 'italic',
            },
          },
        });
      }
      editor.setDecorations(eolDecorationType, chips);
    }
  }
}

function unseenAiPins(): Pin[] {
  return session.pins.filter(
    (p) => p.source === 'ai' && !p.seen && p.status === 'open',
  );
}

function updateBadge(): void {
  if (!treeView) return;
  const n = unseenAiPins().length;
  treeView.badge =
    n > 0 ? { value: n, tooltip: t('badge.unseen', n) } : undefined;
}

async function notifyAiPins(added: number): Promise<void> {
  if (added <= 0) return;
  const choice = await vscode.window.showInformationMessage(
    t('notify.aiArrived', added),
    t('notify.viewPin'),
  );
  if (choice === t('notify.viewPin')) {
    const first = unseenAiPins()[0];
    if (first) {
      await vscode.commands.executeCommand('whatabout.revealPin', first.id);
    }
  }
}

type TreeNode =
  | { kind: 'label'; label: string }
  | { kind: 'pin'; pin: Pin }
  | { kind: 'unread'; line: string };

class PinTreeProvider implements vscode.TreeDataProvider<TreeNode> {
  private emitter = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.emitter.event;

  refresh(): void {
    this.emitter.fire();
  }

  getTreeItem(node: TreeNode): vscode.TreeItem {
    if (node.kind === 'label') {
      const label = session.labels.find((l) => l.id === node.label);
      const count = session.pins.filter((p) => p.label === node.label).length;
      const item = new vscode.TreeItem(
        `${node.label}${label?.name ? `: ${label.name}` : ''} (${count})`,
        vscode.TreeItemCollapsibleState.Expanded,
      );
      item.contextValue = 'label';
      return item;
    }
    if (node.kind === 'unread') {
      const item = new vscode.TreeItem(
        t('tree.unreadPin', node.line.trim()),
        vscode.TreeItemCollapsibleState.None,
      );
      item.contextValue = 'unread';
      return item;
    }
    const pin = node.pin;
    const item = new vscode.TreeItem(
      `${pin.id} ${pin.file}:${pin.startLine}` +
        (pin.status === 'lost' ? t('tree.lost') : '') +
        (pin.status === 'resolved'
          ? pin.resolvedBy === 'proposal'
            ? t('tree.fulfilled')
            : pin.resolvedBy === 'ai'
              ? t('tree.aiResolved')
              : t('tree.resolved')
          : ''),
      vscode.TreeItemCollapsibleState.None,
    );
    item.description =
      `${pin.source === 'ai' ? 'AI · ' : ''}R${pin.round}` +
      (pin.note ? ` · ${pin.note}` : '');
    item.contextValue = pin.status === 'resolved' ? 'pinResolved' : 'pin';
    item.command = {
      command: 'whatabout.revealPin',
      title: 'Reveal Pin',
      arguments: [pin.id],
    };
    return item;
  }

  getChildren(node?: TreeNode): TreeNode[] {
    if (!node) {
      // Pin-less labels are listed too (with a 0 count), so a label
      // created by mistake can be seen and deleted here.
      const out: TreeNode[] = session.labels.map((l) => ({
        kind: 'label',
        label: l.id,
      }));
      for (const line of unreadLines) out.push({ kind: 'unread', line });
      return out;
    }
    if (node.kind === 'label') {
      return session.pins
        .filter((p) => p.label === node.label)
        .map((pin) => ({ kind: 'pin', pin }));
    }
    return [];
  }
}

async function mergeParsedSheet(text: string): Promise<number> {
  const { session: parsed, unread } = parseSheet(text, 'ai');
  unreadLines = unread;
  for (const label of parsed.labels) ensureLabel(session, label.id, label.name);
  for (const pin of parsed.pins) await hydratePin(pin);
  const added = mergeAiPins(session, parsed.pins);
  pruneLabels(session, protectedLabels);
  await persist();
  tree.refresh();
  updateBadge();
  refreshDecorations();
  composer?.setLabels(session.labels);
  return added;
}

interface ReturnMerge {
  added: number;
  resolved: number;
  deleted: number;
}

async function mergeReturnJson(text: string): Promise<ReturnMerge> {
  const doc = parsePinsJson(text);
  unreadLines = doc.unread;
  for (const label of doc.labels) ensureLabel(session, label.id, label.name);
  for (const pin of doc.pins) {
    if (!pin.anchor.text) await hydratePin(pin);
  }
  const added = mergeAiPins(session, doc.pins);
  // The AI may also finish its own pins (the user asked it to fix a
  // pinned spot and clean up). applyAiFinishes refuses the user's
  // pins, so a crafted return file cannot close the user's board.
  const fin = applyAiFinishes(session, {
    resolve: doc.resolveIds,
    delete: doc.deleteIds,
  });
  pruneLabels(session, protectedLabels);
  await persist();
  tree.refresh();
  updateBadge();
  refreshDecorations();
  composer?.setLabels(session.labels);
  return { added, resolved: fin.resolved, deleted: fin.deleted };
}

function tombstone(ids: string[]): void {
  for (const id of ids) {
    if (!session.deletedIds.includes(id)) session.deletedIds.push(id);
  }
}

/** Delete any return files currently on disk (best effort). Called when
 * the user deletes pins or ends the session, so a stale return file does
 * not survive to the next start. */
async function consumeReturnFiles(): Promise<void> {
  for (const name of ['return.md']) {
    const uri = workUri(name);
    if (!uri) continue;
    try {
      await vscode.workspace.fs.delete(uri, {
        recursive: false,
        useTrash: false,
      });
    } catch {
      // Absent or locked; tombstones and the stale check still protect.
    }
  }
  // Pending per-writer returns go with the session too; the script
  // recreates the folder on its next run.
  const returnsUri = workUri('returns');
  if (returnsUri) {
    try {
      await vscode.workspace.fs.delete(returnsUri, {
        recursive: true,
        useTrash: false,
      });
    } catch {
      // Absent or locked; tombstones and the stale check still protect.
    }
  }
}

/** Escape a pin note for a Markdown hover: notes can be AI-written, and
 * raw markdown would let one embed remote images (a tracking fetch on
 * hover) or misleading links. */
function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_[\]()#<>!|])/g, '\\$1');
}

async function watchReturnFile(
  context: vscode.ExtensionContext,
): Promise<void> {
  const root = wsRoot();
  if (!root) return;
  // Return files are consumed: after merging, the file is deleted.
  // Leaving it in place resurrects pins — merging dedupes by id, so a
  // pin the user deleted (its id gone from pins.json) would be imported
  // again on the next start as if it were new.
  const consume = async (uri: vscode.Uri): Promise<void> => {
    try {
      await vscode.workspace.fs.delete(uri, {
        recursive: false,
        useTrash: false,
      });
    } catch {
      // Already gone or locked; the next merge dedupes by id anyway.
    }
  };
  // The script's input file is the script's own working file: a clean
  // run deletes it, a failed run leaves it for the AI to fix and
  // re-run. The extension never touches it.

  const handle = async (uri: vscode.Uri, silent = false): Promise<void> => {
    const text = await readText(uri);
    if (!text || !text.trim()) return;
    const added = await mergeParsedSheet(text);
    await consume(uri);
    if (!silent) await notifyAiPins(added);
  };
  const pattern = new vscode.RelativePattern(
    root,
    `${WORK_DIR}/return.md`,
  );
  const watcher = vscode.workspace.createFileSystemWatcher(pattern);
  watcher.onDidCreate((uri) => void handle(uri));
  watcher.onDidChange((uri) => void handle(uri));
  context.subscriptions.push(watcher);

  // Returns land as one file per writer invocation under returns/ —
  // two agents returning at the same time must not overwrite each
  // other on a single fixed-name file.
  const handleJson = async (
    uri: vscode.Uri,
    silent = false,
  ): Promise<void> => {
    const text = await readText(uri);
    if (!text || !text.trim()) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return; // Not (yet) valid JSON; leave the file alone.
    }
    if (!parsed || typeof parsed !== 'object') return;
    const merged = await mergeReturnJson(text);
    await consume(uri);
    if (!silent) {
      await notifyAiPins(merged.added);
      if (merged.resolved > 0 || merged.deleted > 0) {
        void vscode.window.showInformationMessage(
          t('notify.aiFinished', merged.resolved, merged.deleted),
        );
      }
    }
  };
  const jsonPattern = new vscode.RelativePattern(
    root,
    `${WORK_DIR}/returns/*.json`,
  );
  const jsonWatcher = vscode.workspace.createFileSystemWatcher(jsonPattern);
  jsonWatcher.onDidCreate((uri) => void handleJson(uri));
  jsonWatcher.onDidChange((uri) => void handleJson(uri));
  context.subscriptions.push(jsonWatcher);

  // Another editor instance holding the same board saves pins.json:
  // fold its state in instead of overwriting it on the next local
  // save. Own writes are recognised by content and ignored.
  const pinsPattern = new vscode.RelativePattern(
    root,
    `${WORK_DIR}/pins.json`,
  );
  const pinsWatcher = vscode.workspace.createFileSystemWatcher(pinsPattern);
  let pinsTimer: ReturnType<typeof setTimeout> | undefined;
  const handlePins = async (): Promise<void> => {
    const uri = workUri('pins.json');
    if (!uri) return;
    const text = await readText(uri);
    if (!text || text === lastPinsJsonText) return;
    lastPinsJsonText = text;
    if (foldDiskPins(text)) await persist();
  };
  const schedulePins = (): void => {
    if (pinsTimer) clearTimeout(pinsTimer);
    pinsTimer = setTimeout(() => void handlePins(), 300);
  };
  pinsWatcher.onDidCreate(schedulePins);
  pinsWatcher.onDidChange(schedulePins);
  context.subscriptions.push(pinsWatcher);

  // Initial scan: a return file written while the editor was closed (or
  // just before the watchers were ready) must not be missed. But a return
  // file OLDER than the last saved pins.json has already been incorporated
  // — whatever it still lists that the session lacks was deleted on
  // purpose. Consume such stale files without merging.
  let pinsMtime = 0;
  const pinsUri = workUri('pins.json');
  if (pinsUri) {
    try {
      pinsMtime = (await vscode.workspace.fs.stat(pinsUri)).mtime;
    } catch {
      pinsMtime = 0;
    }
  }
  const isStale = async (uri: vscode.Uri): Promise<boolean> => {
    if (pinsMtime <= 0) return false;
    try {
      // A 2-second margin: a return file written at nearly the same time
      // as the last save (coarse filesystem timestamps, an AI answering
      // just before the editor closed) counts as fresh, not stale.
      return (await vscode.workspace.fs.stat(uri)).mtime + 2000 < pinsMtime;
    } catch {
      return false;
    }
  };
  const returnsUri = workUri('returns');
  if (returnsUri) {
    let entries: [string, vscode.FileType][] = [];
    try {
      entries = await vscode.workspace.fs.readDirectory(returnsUri);
    } catch {
      entries = []; // No returns folder yet.
    }
    const pending = entries
      .filter(
        ([name, type]) =>
          type === vscode.FileType.File && name.endsWith('.json'),
      )
      .map(([name]) => vscode.Uri.joinPath(returnsUri, name));
    const withMtime = await Promise.all(
      pending.map(async (uri) => {
        let mtime = 0;
        try {
          mtime = (await vscode.workspace.fs.stat(uri)).mtime;
        } catch {
          // Keep 0; the file is processed as fresh below.
        }
        return { uri, mtime };
      }),
    );
    // Oldest first, so finish instructions land in write order.
    withMtime.sort((a, b) => a.mtime - b.mtime);
    for (const { uri } of withMtime) {
      if (await isStale(uri)) await consume(uri);
      else await handleJson(uri, true);
    }
  }
  const existingMd = workUri('return.md');
  if (existingMd) {
    if (await isStale(existingMd)) await consume(existingMd);
    else await handle(existingMd, true);
  }
}

async function retireLegacyWorkspaceSkills(
  context: vscode.ExtensionContext,
): Promise<void> {
  const root = wsRoot();
  if (!root) return;
  const version = String(context.extension.packageJSON.version);
  if ((await checkSkills(version)).kind !== 'current') return;
  const legacy = await checkLegacyWorkspaceSkills(root);
  if (legacy === 'unmodified') {
    await removeLegacyWorkspaceSkills(root);
  } else if (legacy === 'modified') {
    void vscode.window.showWarningMessage(t('skills.legacyKept'));
  }
}

/**
 * Agents read their Skills at startup, so a deployment only takes
 * effect in a fresh window. Offer the reload as soon as a deployment
 * has actually written Skill files — without it, a successful install
 * looks like "installed but does not work" until the editor happens
 * to be restarted.
 */
async function offerReloadAfterSkillsDeploy(): Promise<void> {
  const choice = await vscode.window.showInformationMessage(
    t('skills.reloadHint'),
    t('common.reloadWindow'),
    t('common.later'),
  );
  if (choice === t('common.reloadWindow')) {
    await vscode.commands.executeCommand('workbench.action.reloadWindow');
  }
}

async function maybeUpdateSkills(
  context: vscode.ExtensionContext,
): Promise<void> {
  const version = String(context.extension.packageJSON.version);
  const state = await checkSkills(version);
  if (state.kind === 'updateAvailable' && !state.modified) {
    const deployed = await deploySkills(context.extensionUri, version);
    void vscode.window.showInformationMessage(
      t('skills.updatedTo', version),
    );
    if (deployed) await offerReloadAfterSkillsDeploy();
  } else if (state.kind === 'updateAvailable' && state.modified) {
    const choice = await vscode.window.showWarningMessage(
      t('skills.modifiedWarn'),
      t('common.overwrite'),
      t('common.skip'),
    );
    if (choice === t('common.overwrite')) {
      const deployed = await deploySkills(context.extensionUri, version);
      if (deployed) await offerReloadAfterSkillsDeploy();
    }
  } else if (state.kind === 'notInstalled') {
    // Migration from <= 1.0.x: a legacy workspace deployment proves the
    // user already opted in, so move it to the personal folders.
    const root = wsRoot();
    if (root && (await checkLegacyWorkspaceSkills(root)) !== 'none') {
      const deployed = await deploySkills(context.extensionUri, version);
      void vscode.window.showInformationMessage(t('skills.migrated'));
      if (deployed) await offerReloadAfterSkillsDeploy();
    } else if (!context.globalState.get<boolean>('skillsPromptDeclined')) {
      // First run with no deployment anywhere: offer once. Declining is
      // remembered; the Install command stays available regardless.
      const choice = await vscode.window.showInformationMessage(
        t('skills.offerInstall'),
        t('common.deploy'),
        t('common.later'),
      );
      if (choice === t('common.deploy')) {
        const deployed = await deploySkills(context.extensionUri, version);
        void vscode.window.showInformationMessage(t('skills.deployed'));
        if (deployed) await offerReloadAfterSkillsDeploy();
      } else {
        await context.globalState.update('skillsPromptDeclined', true);
      }
    }
  }
  await retireLegacyWorkspaceSkills(context);
}

export async function activate(
  context: vscode.ExtensionContext,
): Promise<void> {
  output = vscode.window.createOutputChannel('WhatAbout');
  tree = new PinTreeProvider();
  treeView = vscode.window.createTreeView('whatabout.pins', {
    treeDataProvider: tree,
  });
  context.subscriptions.push(treeView);
  eolDecorationType = vscode.window.createTextEditorDecorationType({});
  context.subscriptions.push(eolDecorationType);
  composer = new ComposerProvider({
    onAdd: addPinFromComposer,
    onCreateLabel: createLabelFromComposer,
  });
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('whatabout.composer', composer),
  );
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((e) => updateSnapshot(e)),
    vscode.window.onDidChangeTextEditorSelection((e) =>
      updateSnapshot(e.textEditor),
    ),
  );
  await restore();
  composer.setLabels(session.labels);
  updateSnapshot(vscode.window.activeTextEditor);
  tree.refresh();
  updateBadge();

  const reg = (id: string, fn: (...args: never[]) => unknown): void => {
    context.subscriptions.push(vscode.commands.registerCommand(id, fn));
  };

  reg('whatabout.refresh', () => {
    tree.refresh();
    refreshDecorations();
  });

  reg('whatabout.newLabel', async () => {
    updateSnapshot(vscode.window.activeTextEditor);
    composer.setPreset('new');
    await vscode.commands.executeCommand('whatabout.composer.focus');
  });

  reg('whatabout.addPin', async () => {
    updateSnapshot(vscode.window.activeTextEditor);
    const last = session.labels[session.labels.length - 1];
    composer.setPreset('existing', last?.id);
    await vscode.commands.executeCommand('whatabout.composer.focus');
  });

  reg('whatabout.revealPin', async (id: string) => {
    const pin = session.pins.find((p) => p.id === id);
    const root = wsRoot();
    if (!pin || !root) return;
    if (!pin.seen) {
      pin.seen = true;
      await persist();
      tree.refresh();
      updateBadge();
      refreshDecorations();
    }
    const uri = vscode.Uri.joinPath(root, ...pin.file.split('/'));
    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc);
    const line = Math.min(pin.startLine - 1, doc.lineCount - 1);
    const range = new vscode.Range(line, 0, line, 0);
    editor.selection = new vscode.Selection(range.start, range.end);
    editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
  });

  reg('whatabout.deletePin', async (arg?: TreeNode | string) => {
    const id =
      typeof arg === 'string'
        ? arg
        : arg?.kind === 'pin'
          ? arg.pin.id
          : undefined;
    if (!id || !session.pins.some((p) => p.id === id)) return;
    tombstone([id]);
    session.pins = session.pins.filter((p) => p.id !== id);
    pruneLabels(session, protectedLabels);
    await persist();
    await consumeReturnFiles();
    tree.refresh();
    updateBadge();
    refreshDecorations();
    composer?.setLabels(session.labels);
  });

  reg('whatabout.deleteLabel', async (node?: TreeNode) => {
    if (!node || node.kind !== 'label') return;
    const label = session.labels.find((l) => l.id === node.label);
    const count = session.pins.filter((p) => p.label === node.label).length;
    if (count > 0) {
      const choice = await vscode.window.showWarningMessage(
        t(
          'label.deleteConfirm',
          `${node.label}${label?.name ? `: ${label.name}` : ''}`,
          count,
        ),
        { modal: true },
        t('common.delete'),
      );
      if (choice !== t('common.delete')) return;
    }
    tombstone(
      session.pins.filter((p) => p.label === node.label).map((p) => p.id),
    );
    session.pins = session.pins.filter((p) => p.label !== node.label);
    session.labels = session.labels.filter((l) => l.id !== node.label);
    protectedLabels.delete(node.label);
    pruneLabels(session, protectedLabels);
    await persist();
    await consumeReturnFiles();
    tree.refresh();
    updateBadge();
    refreshDecorations();
    composer?.setLabels(session.labels);
  });

  reg('whatabout.resolvePin', async (arg?: TreeNode | string) => {
    const pin =
      typeof arg === 'string'
        ? session.pins.find((p) => p.id === arg)
        : arg?.kind === 'pin'
          ? arg.pin
          : undefined;
    if (!pin) return;
    pin.status = 'resolved';
    delete pin.resolvedBy;
    await persist();
    tree.refresh();
    updateBadge();
    refreshDecorations();
  });

  reg('whatabout.reopenPin', async (arg?: TreeNode | string) => {
    const pin =
      typeof arg === 'string'
        ? session.pins.find((p) => p.id === arg)
        : arg?.kind === 'pin'
          ? arg.pin
          : undefined;
    if (!pin || pin.status !== 'resolved') return;
    pin.status = 'open';
    delete pin.resolvedBy;
    await persist();
    tree.refresh();
    updateBadge();
    refreshDecorations();
  });

  reg('whatabout.copySheet', async () => {
    await vscode.env.clipboard.writeText(toSheet(session, session.pins));
    void vscode.window.showInformationMessage(
      t('sheet.copied'),
    );
  });

  reg('whatabout.importSheet', async () => {
    const text = await vscode.env.clipboard.readText();
    if (!text.trim()) return;
    const added = await mergeParsedSheet(text);
    void vscode.window.showInformationMessage(
      t('sheet.imported', added) +
        (unreadLines.length > 0
          ? t('sheet.importedUnread', unreadLines.length)
          : ''),
    );
  });

  reg('whatabout.clearSession', async () => {
    const choice = await vscode.window.showWarningMessage(
      t('session.endConfirm'),
      t('session.end'),
      t('common.cancel'),
    );
    if (choice !== t('session.end')) return;
    const deleted = session.deletedIds.concat(session.pins.map((p) => p.id));
    session = emptySession(session.title);
    session.deletedIds = [...new Set(deleted)];
    unreadLines = [];
    await persist();
    await consumeReturnFiles();
    tree.refresh();
    updateBadge();
    refreshDecorations();
    composer?.setLabels(session.labels);
  });

  // State-aware deploy shared by the Install and Update commands: no
  // confirmation unless edited files would actually be overwritten, and
  // no "overwrite" wording when nothing is deployed yet.
  const deployWithGuard = async (): Promise<void> => {
    const version = String(context.extension.packageJSON.version);
    const state = await checkSkills(version);
    if (state.kind === 'current') {
      void vscode.window.showInformationMessage(
        t('skills.alreadyCurrent', version),
      );
      return;
    }
    if (state.kind === 'updateAvailable' && state.modified) {
      const choice = await vscode.window.showWarningMessage(
        t('skills.modifiedWarn'),
        t('common.overwrite'),
        t('common.cancel'),
      );
      if (choice !== t('common.overwrite')) return;
    }
    const deployed = await deploySkills(context.extensionUri, version);
    await retireLegacyWorkspaceSkills(context);
    void vscode.window.showInformationMessage(
      state.kind === 'notInstalled'
        ? t('skills.deployed')
        : t('skills.updatedLatest'),
    );
    if (deployed) await offerReloadAfterSkillsDeploy();
  };

  reg('whatabout.installSkills', deployWithGuard);
  reg('whatabout.updateSkills', deployWithGuard);

  reg('whatabout.removeSkills', async () => {
    const choice = await vscode.window.showWarningMessage(
      t('skills.removeConfirm'),
      t('common.delete'),
      t('common.cancel'),
    );
    if (choice !== t('common.delete')) return;
    let res = await removeSkills(context.extensionUri, false);
    if (res.keptModified.length > 0) {
      const force = await vscode.window.showWarningMessage(
        t('skills.removeModifiedWarn', res.keptModified.length),
        t('common.delete'),
        t('common.cancel'),
      );
      if (force === t('common.delete')) {
        res = await removeSkills(context.extensionUri, true);
      } else {
        void vscode.window.showInformationMessage(
          t('skills.removeKept', res.keptModified.length),
        );
        return;
      }
    }
    void vscode.window.showInformationMessage(
      res.deleted > 0 ? t('skills.removed') : t('skills.nothingToRemove'),
    );
  });

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => refreshDecorations()),
    vscode.workspace.onDidChangeTextDocument((e) => {
      void relocateDocument(e.document, false);
    }),
    vscode.workspace.onDidOpenTextDocument((doc) => {
      void relocateDocument(doc);
    }),
  );

  await watchReturnFile(context);
  await maybeUpdateSkills(context);
  refreshDecorations();
}

export function deactivate(): void {
  for (const dt of decorationTypes.values()) dt.dispose();
  decorationTypes.clear();
}
