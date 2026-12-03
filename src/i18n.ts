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
  'composer.labelsHint': ['（複数選べます）', '(you can select several)'],
  'hover.resolve': ['解決', 'Resolve'],
  'hover.delete': ['削除', 'Delete'],
  'hover.proposalDelete': [
    'AIの提案：この範囲を削除',
    'AI proposal: delete this range',
  ],
  'hover.proposalReplace': [
    'AIの提案：次のコードに置き換え',
    'AI proposal: replace with the following code',
  ],
  'composer.needLabel': [
    'ラベルを1つ以上選ぶか、新規ラベルに名前を付けてください',
    'Select at least one label, or name a new one',
  ],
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
  'composer.createLabel': ['作成', 'Create'],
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
  'notify.aiFinished': [
    'WhatAbout: AI がピンを片付けました（解決 {0} 件・削除 {1} 件）',
    'WhatAbout: The AI finished its pins ({0} resolved, {1} deleted)',
  ],
  'tree.unreadPin': ['読めなかったピン: {0}', 'Unreadable pin: {0}'],
  'tree.lost': ['（行方不明）', ' (lost)'],
  'tree.resolved': ['（解決済み）', ' (resolved)'],
  'tree.fulfilled': ['（提案どおり実施）', ' (proposal fulfilled)'],
  'tree.aiResolved': ['（AIが解決）', ' (resolved by AI)'],
  'skills.updatedTo': [
    'WhatAbout: 同梱 Skills を {0} に更新しました',
    'WhatAbout: Bundled Skills updated to {0}',
  ],
  'skills.modifiedWarn': [
    'WhatAbout: 展開済みの Skills が編集されています。最新の同梱版で上書きしますか？',
    'WhatAbout: The deployed Skills have been edited. Overwrite them with the latest bundled version?',
  ],
  'skills.deployed': [
    'WhatAbout: Skills を個人領域（~/.agents/skills と ~/.kiro/skills）に展開しました',
    'WhatAbout: Skills deployed to your personal folders (~/.agents/skills and ~/.kiro/skills)',
  ],
  'skills.migrated': [
    'WhatAbout: 同梱 Skills を個人領域に移しました（全ワークスペースで使えます）',
    'WhatAbout: Bundled Skills moved to your personal folders (available in every workspace)',
  ],
  'skills.legacyKept': [
    'WhatAbout: このワークスペースの .agents/skills に編集済みの旧 Skills が残っています。個人領域の Skills と重複するので、不要なら削除してください',
    'WhatAbout: Edited legacy Skills remain in this workspace\u2019s .agents/skills and may shadow the personal ones \u2014 delete them if you no longer need them',
  ],
  'skills.removeConfirm': [
    '個人領域の同梱 Skills（~/.agents/skills と ~/.kiro/skills の whatabout-send / whatabout-return）を削除しますか？',
    'Remove the bundled Skills (whatabout-send / whatabout-return) from your personal folders (~/.agents/skills and ~/.kiro/skills)?',
  ],
  'skills.removeModifiedWarn': [
    '編集済みの Skills ファイルが {0} 件あります。それでも削除しますか？',
    '{0} deployed Skill file(s) have been edited. Delete them anyway?',
  ],
  'skills.removeKept': [
    'WhatAbout: 編集済みの {0} 件は残しました',
    'WhatAbout: Kept {0} edited file(s)',
  ],
  'skills.removed': [
    'WhatAbout: 同梱 Skills を個人領域から削除しました',
    'WhatAbout: Bundled Skills removed from your personal folders',
  ],
  'skills.nothingToRemove': [
    'WhatAbout: 削除できる同梱 Skills はありませんでした',
    'WhatAbout: No bundled Skills to remove',
  ],
  'skills.offerInstall': [
    'WhatAbout: AI と場所を指し合うためのスキル（AI への指示書ファイル）を、共通の置き場 ~/.agents/skills と ~/.kiro/skills にコピーしますか？ どのプロジェクトでも使えるようになります',
    'WhatAbout: Copy the WhatAbout skills (instruction files for your AI agent) to the shared skill folders ~/.agents/skills and ~/.kiro/skills? They will then work in every project.',
  ],
  'skills.alreadyCurrent': [
    'WhatAbout: 同梱 Skills は既に最新です（{0}）',
    'WhatAbout: The bundled Skills are already up to date ({0})',
  ],
  'skills.updatedLatest': [
    'WhatAbout: Skills を最新版に更新しました',
    'WhatAbout: Skills updated to the latest version',
  ],
  'skills.reloadHint': [
    'WhatAbout: Skills はエージェントが起動時に読み込みます。配置した Skills を使うには、ウィンドウの再読み込み（エディタの再起動）が必要です',
    'WhatAbout: Agents read their Skills at startup. To use the deployed Skills, reload the window (restart the editor)',
  ],
  'common.reloadWindow': ['ウィンドウを再読み込み', 'Reload Window'],
  'common.overwrite': ['上書きする', 'Overwrite'],
  'common.deploy': ['コピーする', 'Copy'],
  'common.later': ['後で', 'Later'],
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
