import * as crypto from 'node:crypto';
import * as vscode from 'vscode';
import { t } from './i18n';
import type { Label } from './pins';

export interface ComposerCallbacks {
  onAdd: (
    labelIds: string[],
    newLabelName: string,
    note: string,
  ) => Promise<string | null>;
  onCreateLabel: (name: string) => Promise<string | null>;
}

interface AddMessage {
  type: 'add';
  labelIds: string[];
  newLabelName: string;
  note: string;
}

interface CreateLabelMessage {
  type: 'createLabel';
  name: string;
}

/**
 * The pin composer: one place in the side panel to pick one or more
 * labels (or name a new one), write the note and add a pin per label
 * for the current editor selection — no command-palette input boxes,
 * no focus hopping.
 */
export class ComposerProvider implements vscode.WebviewViewProvider {
  private view: vscode.WebviewView | undefined;
  private labels: Label[] = [];
  private selectionText: string | null = null;
  private preset: { mode: 'existing' | 'new'; labelId?: string } = {
    mode: 'existing',
  };

  constructor(private readonly callbacks: ComposerCallbacks) {}

  setLabels(labels: Label[]): void {
    this.labels = labels;
    this.pushState();
  }

  setSelection(text: string | null): void {
    this.selectionText = text;
    this.pushState();
  }

  setPreset(mode: 'existing' | 'new', labelId?: string): void {
    this.preset = { mode, labelId };
    this.pushState();
  }

  private pushState(): void {
    if (!this.view) return;
    void this.view.webview.postMessage({
      type: 'state',
      labels: this.labels,
      selectionText: this.selectionText,
      preset: this.preset,
    });
  }

  /** Tell the webview a label was just created, so it can select it. */
  notifyLabelCreated(labelId: string): void {
    void this.view?.webview.postMessage({ type: 'labelCreated', labelId });
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.html = this.html(view.webview);
    view.webview.onDidReceiveMessage(
      async (msg: AddMessage | CreateLabelMessage | { type: 'ready' }) => {
        if (msg.type === 'ready') {
          this.pushState();
          return;
        }
        if (msg.type === 'createLabel') {
          const error = await this.callbacks.onCreateLabel(msg.name);
          if (error) {
            void view.webview.postMessage({ type: 'error', message: error });
          }
          return;
        }
        if (msg.type === 'add') {
          const error = await this.callbacks.onAdd(
            msg.labelIds,
            msg.newLabelName,
            msg.note,
          );
          void view.webview.postMessage(
            error ? { type: 'error', message: error } : { type: 'added' },
          );
        }
      },
    );
  }

  private html(webview: vscode.Webview): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    return `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<style>
  body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); padding: 8px 10px; }
  .sel { background: var(--vscode-editorWidget-background); border: 1px solid var(--vscode-widget-border); border-radius: 4px; padding: 6px 8px; margin-bottom: 10px; word-break: break-all; }
  .sel.none { opacity: 0.7; }
  .caption { font-size: 11px; text-transform: uppercase; opacity: 0.75; margin: 10px 0 4px; }
  .hint { text-transform: none; }
  #chips { display: flex; flex-wrap: wrap; gap: 4px; }
  .chip { border: 1px solid var(--vscode-button-border, transparent); background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border-radius: 10px; padding: 2px 9px; cursor: pointer; font-size: 12px; }
  .chip.selected { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
  input[type="text"], textarea { width: 100%; box-sizing: border-box; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border, transparent); border-radius: 3px; padding: 5px 6px; margin-top: 4px; font-family: inherit; }
  textarea { min-height: 52px; resize: vertical; }
  #newNameRow { display: none; gap: 4px; align-items: center; margin-top: 4px; }
  #newNameRow input { flex: 1; margin-top: 0; }
  #createLabel { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: 1px solid var(--vscode-button-border, transparent); border-radius: 3px; padding: 5px 10px; cursor: pointer; white-space: nowrap; font-family: inherit; }
  #add { width: 100%; margin-top: 10px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; border-radius: 3px; padding: 6px; cursor: pointer; font-size: 13px; }
  #add:hover { background: var(--vscode-button-hoverBackground); }
  #status { min-height: 16px; margin-top: 6px; font-size: 12px; }
  #status.error { color: var(--vscode-errorForeground); }
</style>
</head>
<body>
  <div class="caption">${t('composer.selection')}</div>
  <div id="selection" class="sel none">${t('composer.noSelection')}</div>
  <div class="caption">${t('composer.label')} <span class="hint">${t('composer.labelsHint')}</span></div>
  <div id="chips"></div>
  <div id="newNameRow"><input type="text" id="newName" placeholder="${t('composer.newLabelName')}"><button id="createLabel">${t('composer.createLabel')}</button></div>
  <div class="caption">${t('composer.note')}</div>
  <textarea id="note" placeholder="${t('composer.notePlaceholder')}"></textarea>
  <button id="add">${t('composer.add')}</button>
  <div id="status"></div>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  let state = { labels: [], selectionText: null, preset: { mode: 'existing' } };
  let selected = new Set();
  let newOpen = false;
  let firstState = true;

  const chipsEl = document.getElementById('chips');
  const selEl = document.getElementById('selection');
  const newRow = document.getElementById('newNameRow');
  const statusEl = document.getElementById('status');

  function render() {
    selEl.textContent = state.selectionText || ${JSON.stringify(t('composer.noSelection'))};
    selEl.classList.toggle('none', !state.selectionText);
    chipsEl.innerHTML = '';
    for (const l of state.labels) {
      const b = document.createElement('button');
      b.className = 'chip' + (selected.has(l.id) ? ' selected' : '');
      b.textContent = l.id + (l.name ? ': ' + l.name : '');
      b.onclick = () => {
        if (selected.has(l.id)) selected.delete(l.id); else selected.add(l.id);
        render();
      };
      chipsEl.appendChild(b);
    }
    const nb = document.createElement('button');
    nb.className = 'chip' + (newOpen ? ' selected' : '');
    nb.textContent = ${JSON.stringify(t('composer.newLabelChip'))};
    nb.onclick = () => {
      newOpen = !newOpen;
      render();
      if (newOpen) document.getElementById('newName').focus();
    };
    chipsEl.appendChild(nb);
    newRow.style.display = newOpen ? 'flex' : 'none';
  }

  function createLabel() {
    vscode.postMessage({
      type: 'createLabel',
      name: document.getElementById('newName').value.trim(),
    });
  }
  document.getElementById('createLabel').onclick = createLabel;
  document.getElementById('newName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') createLabel();
  });

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m.type === 'state') {
      state = m;
      if (m.preset) {
        if (m.preset.mode === 'new') newOpen = true;
        if (m.preset.labelId) selected = new Set([m.preset.labelId]);
      }
      // Drop selections whose labels no longer exist.
      selected = new Set([...selected].filter((id) => state.labels.some((l) => l.id === id)));
      if (firstState && selected.size === 0 && state.labels.length) {
        selected.add(state.labels[state.labels.length - 1].id);
      }
      if (!state.labels.length) newOpen = true;
      firstState = false;
      render();
    } else if (m.type === 'labelCreated') {
      selected.add(m.labelId);
      document.getElementById('newName').value = '';
      render();
      document.getElementById('newName').focus();
    } else if (m.type === 'added') {
      document.getElementById('note').value = '';
      document.getElementById('newName').value = '';
      statusEl.textContent = ${JSON.stringify(t('composer.added'))};
      statusEl.className = '';
    } else if (m.type === 'error') {
      statusEl.textContent = m.message;
      statusEl.className = 'error';
    }
  });

  document.getElementById('add').onclick = () => {
    statusEl.textContent = '';
    vscode.postMessage({
      type: 'add',
      labelIds: [...selected],
      newLabelName: newOpen ? document.getElementById('newName').value.trim() : '',
      note: document.getElementById('note').value.trim(),
    });
  };
  vscode.postMessage({ type: 'ready' });
</script>
</body>
</html>`;
  }
}
