import * as vscode from 'vscode';

/**
 * UI strings follow the VS Code display language: Japanese when the
 * display language is Japanese, English otherwise. (Manifest strings —
 * view names and command titles — are localised separately through
 * package.nls.json / package.nls.ja.json; view titles stay in English
 * in both, by design.)
 */
const JA = vscode.env.language.toLowerCase().startsWith('ja');

const STRINGS = {
  'composer.noSelection': [
    'エディタで範囲を選んでください',
    'Select a range in the editor',
  ],
  'composer.selection': ['選択中', 'Selection'],
  'composer.label': ['ラベル', 'Label'],
  'composer.newLabelName': [
    '新しいラベルの名前（例：同じ現象）',
    'Name for the new label (e.g. Same phenomenon)',
  ],
  'composer.note': ['メモ', 'Note'],
  'composer.notePlaceholder': [
    'このピンの意味・伝えておきたいこと',
    'What this pin means — anything to pass on',
  ],
  'composer.add': ['ピンを追加', 'Add Pin'],
  'composer.newLabelChip': ['＋ 新規ラベル', '+ New Label'],
  'composer.added': ['ピンを追加しました', 'Pin added'],
  'composer.needWorkspace': [
    'ワークスペースを開いてください',
    'Open a workspace first',
  ],
  'badge.unseen': ['未確認の AI ピン {0} 件', '{0} unseen AI pin(s)'],
  'notify.aiArrived': [
    'WhatAbout: AI から {0} 件のピンが届きました',
    'WhatAbout: {0} pin(s) arrived from the AI',
  ],
  'notify.viewPin': ['ピンを見る', 'View Pin'],
  'tree.unreadPin': ['読めなかったピン: {0}', 'Unreadable pin: {0}'],
  'tree.lost': ['（行方不明）', ' (lost)'],
  'tree.resolved': ['（解決済み）', ' (resolved)'],
  'skills.updatedTo': [
    'WhatAbout: 同梱 Skills を {0} に更新しました',
    'WhatAbout: Bundled Skills updated to {0}',
  ],
  'skills.modifiedWarn': [
    'WhatAbout: 展開済みの Skills が編集されています。最新の同梱版で上書きしますか？',
    'WhatAbout: The deployed Skills have been edited. Overwrite them with the latest bundled version?',
  ],
  'skills.deployed': [
    'WhatAbout: Skills を .agents/skills に展開しました',
    'WhatAbout: Skills deployed to .agents/skills',
  ],
  'skills.overwriteConfirm': [
    'WhatAbout: 展開済みの Skills を同梱の最新版で上書きしますか？',
    'WhatAbout: Overwrite the deployed Skills with the latest bundled version?',
  ],
  'skills.updatedLatest': [
    'WhatAbout: Skills を最新版に更新しました',
    'WhatAbout: Skills updated to the latest version',
  ],
  'common.overwrite': ['上書きする', 'Overwrite'],
  'common.skip': ['しない', 'Skip'],
  'common.cancel': ['キャンセル', 'Cancel'],
  'common.delete': ['削除する', 'Delete'],
  'label.deleteConfirm': [
    'ラベル {0} と、そのピン {1} 件を削除しますか？',
    'Delete label {0} together with its {1} pin(s)?',
  ],
  'sheet.copied': [
    'WhatAbout: Jam シートをコピーしました',
    'WhatAbout: Jam sheet copied',
  ],
  'sheet.imported': [
    'WhatAbout: {0} 件のピンを取り込みました',
    'WhatAbout: Imported {0} pin(s)',
  ],
  'sheet.importedUnread': [
    '（読めなかった行 {0} 件）',
    ' ({0} unreadable line(s))',
  ],
  'session.endConfirm': [
    'WhatAbout: セッションを終了し、すべてのピンを捨てますか？',
    'WhatAbout: End the session and discard all pins?',
  ],
  'session.end': ['終了する', 'End Session'],
} as const;

export type StringKey = keyof typeof STRINGS;

export function t(key: StringKey, ...args: (string | number)[]): string {
  const entry = STRINGS[key];
  let text: string = entry[JA ? 0 : 1];
  args.forEach((arg, i) => {
    text = text.replace(`{${i}}`, String(arg));
  });
  return text;
}
