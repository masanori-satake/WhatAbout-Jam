# Changelog

All notable changes to WhatAbout-Jam are documented here.
このプロジェクトの notable な変更はここに記録します。

## [1.8.0] - 2026-12-20

### English

- The workspace working folder is now `.whatabout/` instead of `.jam/`. The old name was the series name from when WhatAbout was its only member; with StructMap-Jam (`.structmap/`) and DrawAlong-Jam (`.drawalong/`) beside it, the folder now carries the product name so its owner is obvious at a glance. This is a clean switch with no backward compatibility: pins left in an old `.jam/` folder are not carried over, and the extension does not touch that folder — it stays where it is, and you can delete it yourself once you no longer need it. The bundled Skills are updated to the new folder along with the extension.

### 日本語

- ワークスペースの作業フォルダを `.jam/` から `.whatabout/` に変更した。旧名は WhatAbout がシリーズ唯一のメンバーだった頃のシリーズ名で、StructMap-Jam（`.structmap/`）と DrawAlong-Jam（`.drawalong/`）が並ぶ今は、どの拡張のフォルダか一目で分かるよう製品名を冠した。後方互換は持たない切り替えで、旧 `.jam/` フォルダに残ったピンは引き継がれない。拡張がそのフォルダに触れることはなく、そのまま残るので、不要になったら自分で削除してよい。同梱 Skills も拡張と一緒に新しいフォルダへ更新される。

## [1.7.8] - 2026-12-08

### English

- Series-consistency pass (part C). The extension now declares that it supports untrusted workspaces: it runs no workspace code and reads no workspace settings, so it also works in Restricted Mode instead of being disabled there. The README anchor check is now wired into `npm run lint` (and `check-version` / `update-version` gained their npm scripts), matching the other Jam extensions. The version-bump script now inserts new changelog entries in the series-standard form (`### English` followed by `### 日本語`), and that form is documented in `scripts/README.md`. No other behaviour changes.

### 日本語

- シリーズ不統一是正（C群）の一環。ワークスペースのコードを実行せず、ワークスペース設定も読まないため、制限モード（Restricted Mode）でも動作する旨を宣言した。これまでは制限モードで無効化されていた。README のアンカー検査を `npm run lint` に配線し（あわせて `check-version` / `update-version` の npm スクリプトも追加）、他の Jam 拡張とそろえた。版上げスクリプトが挿入する CHANGELOG の雛形をシリーズ標準形（`### English` → `### 日本語`）にし、その形式を `scripts/README.md` に明記した。その他の動作の変更はない。

## [1.7.7] - 2026-12-08

### English

- Series-consistency pass across the Solo/Duo/Jam extensions. The README no longer carries a "Current version" line in either language (the version badge at the top remains, as in the other extensions). The extension description is now localized, so Japanese VS Code shows a Japanese description instead of the English one. The Marketplace gallery banner colour was removed to match the rest of the series, which does not set one. No behaviour changes.

### 日本語

- Solo/Duo/Jam シリーズの不統一是正の一環。README の日英両方から「Current version」行を削除した（冒頭のバージョンバッヂは他の拡張と同様に残る）。拡張機能の説明文をローカライズし、日本語の VS Code では日本語の説明が表示されるようになった。Marketplace のギャラリーバナー色は、設定していない他のシリーズ各本に合わせて削除した。動作の変更はない。

## [1.7.6] - 2026-12-05

### English

- The "Update Bundled Skills" button in the view title now uses a package icon instead of the cloud-download icon. The old icon suggested the command communicates with a cloud service, but the command only places files locally; the new icon also unifies the symbol with the same button in StructMap-Jam. The button also moved to the far left of the view title, as it is the least frequently used of the title actions.

### 日本語

- ビュータイトルの「同梱スキルを更新」ボタンのアイコンを、クラウドからのダウンロードを連想させるものからパッケージのアイコンに変更した。実際の処理はローカルへのファイル配置のみで外部とは通信しないため、誤解を避けるとともに、StructMap-Jam の同じボタンとシンボルを統一した。あわせて、このボタンはタイトル内の操作の中で最も利用頻度が低いため、配置を一番左へ移動した。

## [1.7.5] - 2026-12-04

### English

- Deploying the bundled Skills (first install, update, or migration) now offers to reload the window when the deployment actually wrote Skill files. Agents read their Skills at startup, so a deployment used to look like "installed but does not work" until the editor happened to be restarted; the new message explains why and its Reload Window button performs the reload on the spot. Nothing extra is shown when the Skills are already up to date, and the deployment behaviour itself — including asking before overwriting edited Skills — is unchanged.

### 日本語

- 同梱 Skills の配置（初回・更新・移行）で、実際に Skills ファイルが書き込まれたときに、ウィンドウの再読み込みを促すようになった。Skills はエージェントが起動時に読み込むため、従来は配置してもエディタを再起動するまで「インストールしたけど動かない」状態に見えた。新しいメッセージがその理由を説明し、「ウィンドウを再読み込み」ボタンでその場で再読み込みできる。既に最新のときは余分な表示はしない。編集済み Skills の上書き前に確認する点を含め、配置の挙動自体は変えていない。

## [1.7.4] - 2026-12-01

### English

- Two editors holding the same board no longer erase each other's pins. When VS Code and Kiro are both open on one workspace, each extension instance keeps its own session and used to overwrite pins.json whole — the last to save silently dropped the other's pins. Saving now folds the on-disk session in first (deletions win from either side, resolution and seen are progress and win, and a pin whose id was independently allocated by both sides is kept under a fresh id), and pins.json is watched so the other instance's saves are picked up live.
- AI returns no longer share one file. The return script used to accumulate every return into a single `.jam/return.json`, so two agents returning at the same time could overwrite each other before the extension picked the file up — and because both allocated pin ids from the same snapshot, a colliding id was silently dropped on merge. Each run now writes its own file under `.jam/returns/`, the script reserves the ids of returns still waiting to be consumed, and if a collision still slips through, the merge keeps the incoming pin under a fresh id instead of dropping it. Return inputs are unique per run too, and the script deletes its input after a clean run.
- This CHANGELOG was reformatted to match the other extensions in the series: every entry is now bilingual (English / 日本語) and the order is newest first.

### 日本語

- 同じ盤面を2つのエディタで開いても、互いのピンが消えなくなった。VS Code と Kiro で同じワークスペースを開くと、拡張がそれぞれ別のセッションを持ち、pins.json を全体上書きしていたため、後から保存した側がもう一方のピンを静かに消していた。保存前にディスク側のセッションを畳み込むようにした（削除はどちらの側からでも勝ち、解決と既読は前進として勝ち、両側で独立に割り当てられた ID のピンは新しい ID を振って残す）。pins.json の変更も監視し、もう一方の保存をその場で取り込む。
- AI の戻りが1つのファイルを共有しなくなった。従来、戻りスクリプトは全ての戻りを `.jam/return.json` 1ファイルに積み増していたため、2つのエージェントが同時に戻すと、拡張が取り込む前に上書きし合うことがあった。ピン ID も同じスナップショットから割り当てるため、衝突した ID のピンは取り込み時に静かに捨てられていた。各回の戻りは `.jam/returns/` に専用ファイルとして書かれるようになり、スクリプトは未消費の戻りが使った ID を予約する。それでも衝突がすり抜けた場合は、取り込み側が新しい ID を振ってピンを残す。戻りの入力ファイルも実行ごとに一意の名前にし、スクリプトが正常終了時にその入力を削除する。
- 本 CHANGELOG を、シリーズの他の拡張と同じ形式に整形した。全項目を英語／日本語の併記とし、並び順を最新順に改めた。

## [1.7.3] - 2026-11-30

### English

- Security and performance audit pass. Security: a proposal's code block in the pin hover could be broken out of with backticks in the proposal text, injecting raw Markdown — the block now uses a fence longer than any backtick run in the text. Sheet export collapses line breaks in titles, label names and notes, so a note cannot forge pin lines on re-import. The JSON parser now enforces intake limits itself (pin/label counts, note and name lengths, anchor size, the proposal caps the return script already had), validates label ids and integer line numbers, and rejects drive-relative paths. Skill manifests can no longer steer reads or deletions outside their deployment (traversal paths ignored, manifest shape validated), whole-file reads are capped at 10 MB in the extension and the return script, the legacy state restore validates what it imports, the composer only accepts labels that exist, and its CSP nonce is cryptographic. Performance: selection snapshots cache the split document per version instead of splitting on every cursor move, relocation reads the document text once per edit and skips files no pin points at, anchor matching compares lines instead of joining strings per window, and decoration refresh scans a file's pins once.

### 日本語

- セキュリティと性能の監査対応。セキュリティ: ピンのホバーに表示する提案のコードブロックは、提案文中のバッククォートでフェンスを抜け出して生の Markdown を注入できた。ブロックは、テキスト中の最長のバッククォート列より長いフェンスを使うようになった。シートのエクスポートではタイトル・ラベル名・メモの改行をつぶし、再インポート時にメモがピン行を偽造できないようにした。JSON パーサー自体が取り込み上限（ピン数・ラベル数、メモと名前の長さ、アンカーの大きさ、戻りスクリプトが既に持っていた提案の上限）を強制するようになり、ラベル ID と整数の行番号を検証し、ドライブ相対パスを拒否する。スキルマニフェストで配置先の外側の読み取りや削除を誘導できなくなり（トラバーサルパスは無視、マニフェストの形を検証）、ファイル全体の読み込みは拡張と戻りスクリプトの両方で 10 MB を上限とし、旧形式の状態復元は取り込む内容を検証し、コンポーザーは存在するラベルだけを受け付け、その CSP nonce は暗号論的なものになった。性能: 選択範囲のスナップショットは、カーソル移動のたびに分割せず、ドキュメントの版ごとに分割結果をキャッシュする。再配置は編集のたびにドキュメントのテキストを1回だけ読み、ピンの無いファイルは読み飛ばす。アンカー照合は窓ごとに文字列を join せず行単位で比較し、装飾の更新はファイルのピンを1回の走査にまとめた。

## [1.7.2] - 2026-11-30

### English

- Fixed: labels the AI creates in a return did not appear in the Pin Composer. The return merges registered the labels in the session and refreshed the Pins tree, but never pushed the new label list to the composer — every other editing path did — so an AI-created label only showed up in the composer after a restart or an unrelated edit. Both return paths (JSON and sheet) now refresh the composer, and ending a session clears its label list too.

### 日本語

- 修正: AI が戻りで作ったラベルが Pin Composer に表示されなかった。戻りのマージはラベルをセッションに登録して Pins ツリーを更新していたが、新しいラベルの一覧をコンポーザーへ渡していなかった（他の編集経路はすべて渡していた）。そのため AI が作ったラベルは、再起動するか無関係な編集をするまでコンポーザーに出なかった。JSON とシートの両方の戻り経路でコンポーザーを更新するようになり、セッションの終了時にもラベル一覧を消去するようにした。

## [1.7.1] - 2026-11-30

### English

- The return script's input file no longer lingers. The return Skill has the AI write its entries to `.jam/return-input.json`, but nothing removed that working file afterwards, so it accumulated in `.jam/` and made the folder look like the agent's scratch area. The extension now deletes the input together with the return file it consumes (a stale return's input goes too; pin deletion and session end sweep it as well), while an input whose script run failed stays in place so the AI can fix and rerun it. The return Skill now also states plainly that the input is the only file an agent creates under `.jam/`, and a transient one.

### 日本語

- 戻りスクリプトの入力ファイルが残り続けなくなった。戻り Skill では AI が `.jam/return-input.json` に項目を書くが、その作業ファイルを後で取り除くものがなく、`.jam/` に溜まってフォルダがエージェントの作業場所のように見えていた。拡張は、取り込んだ戻りファイルと一緒に入力も削除するようになった（古い戻りの入力も同様。ピンの削除やセッションの終了時にも掃除する）。一方、スクリプトの実行に失敗した入力はその場に残り、AI が直して再実行できる。戻り Skill にも、エージェントが `.jam/` の下に作るファイルはこの入力だけであり、一時的なものであることを明記した。

## [1.7.0] - 2026-11-30

### English

- The AI can now finish its own pins. When you ask the AI to do the work a pin points at — "fix this, and mark it resolved when you are done" — the return path accepts finish instructions (`resolve` / `delete` lists of pin ids) alongside new pins. A resolved-by-AI pin is recorded as such in the Pins view ("resolved by AI") and can be reopened like any other resolved pin; a deleted one goes through the same tombstone path as a manual delete, and the extension notifies you how many pins were finished. Only the AI's own pins can be finished: the writer script validates every id against the session, the extension re-checks on intake, and a return file that tries to close the user's pins is refused — the board belongs to the user, the same rule as label ownership. Until now the return path could only add pins, so work the AI completed itself left its pins open (or lost) for the user to close by hand.

### 日本語

- AI が自分のピンを片付けられるようになった。ピンが指す作業を AI に頼む時（「これを直して、終わったら解決にしておいて」）、戻り経路は新しいピンと並んで片付けの指示（ピン ID の `resolve` / `delete` 一覧）を受け付ける。AI が解決したピンは Pins ビューにその旨が記録され（「AIが解決」）、通常の解決済みピンと同じように再び開ける。削除されたピンは手作業の削除と同じ墓石の経路を通り、拡張は片付いたピンの件数を通知する。片付けられるのは AI 自身のピンだけである: 書き込みスクリプトがすべての ID をセッションに対して検証し、拡張も取り込み時に再確認し、利用者のピンを閉じようとする戻りファイルは拒否される — 盤面は利用者のもの、というラベルの所有権と同じ規則。従来、戻り経路はピンの追加しかできず、AI が自分で終えた作業のピンが開いたまま（あるいは行方不明のまま）残り、利用者が手で閉じる必要があった。

## [1.6.0] - 2026-11-30

### English

- AI pins can now carry a machine-readable **proposal** alongside the note: delete the pinned range, or replace it with given code. The return Skill attaches a proposal only when the suggested change is exactly the pinned range, and the pin's hover shows the proposal (including the replacement code) so it can be judged where it stands.
- When you carry a proposal out — by hand, in your own editor — the extension detects it and resolves the pin on its own, recorded as "proposal fulfilled" in the Pins view. Detection is conservative by design: a delete counts only when no line of the pinned range survives, a replace only when the proposed code is found with its surrounding context intact; anything less certain leaves the pin open or lost, as before. The extension never edits your code — it only notices that the change happened. Until now, a pin whose suggestion you acted on ended as "lost", which misrepresented a finished pin as a missing one.

### 日本語

- AI のピンが、メモと並んで機械可読な **proposal**（提案）を持てるようになった: ピンの範囲を削除する、または指定のコードに置き換える、のいずれか。戻り Skill が提案を付けるのは、提案する変更がピンの範囲とちょうど一致する場合だけであり、ピンのホバーに提案（置き換えコードを含む）が表示され、その場で判断できる。
- 提案を自分のエディタで手作業で実施すると、拡張がそれを検出してピンを自動で解決し、Pins ビューに「提案どおり実施（proposal fulfilled）」と記録する。検出は設計上保守的である: 削除はピンの範囲の行が1行も残っていない場合だけ数え、置き換えは提案コードが前後の文脈ごと無事に見つかった場合だけ数える。それより確実でないものは、従来どおりピンを開いたまま、あるいは行方不明のままにする。拡張がコードを編集することは決してなく、変更が起きたことに気づくだけである。従来、提案に沿って直したピンは「行方不明（lost）」で終わり、終わったピンが見つからないピンであるかのように見えていた。

## [1.5.0] - 2026-11-29

### English

- Resolving a pin is no longer one-way: a resolved pin can be reopened from the Pins view (Reopen Pin, inline and in the right-click menu), which puts it back on the editor as an open pin. Resolved pins now carry their own tree context, so they offer Reopen and Delete instead of Resolve.

### 日本語

- ピンの解決が一方向でなくなった: 解決済みのピンを Pins ビューから再び開ける（Reopen Pin、行内と右クリックメニュー）。開き直すと、エディタ上に未解決のピンとして戻る。解決済みピンは専用のツリー文脈を持つようになり、Resolve の代わりに Reopen と Delete を提示する。

## [1.4.0] - 2026-11-29

### English

- Pins can now be judged where they stand: a pin's hover in the editor carries "Mark resolved" and "Delete" actions, so reading an AI pin and deciding "fair point" or "you are worrying too much" completes on the editor itself — no trip to the Pins view, no context switch away from the code. The commands also accept a pin id directly, which is what the hover links use.

### 日本語

- ピンをその場で判断できるようになった: エディタのピンのホバーに「解決にする（Mark resolved）」と「削除（Delete）」の操作を持たせた。AI のピンを読んで「そのとおり」か「気にしすぎ」と決めることがエディタ上で完結する — Pins ビューへ行く必要も、コードから文脈を切り替える必要もない。コマンドはピン ID を直接受け取ることもでき、ホバーのリンクはそれを使う。

## [1.3.1] - 2026-11-29

### English

- The .jam working folder now keeps itself out of git: a .gitignore that ignores everything inside .jam is placed there automatically (by the extension when it saves, and by the return Skill's script when it creates the folder), so pin sessions never show up in a project's git status or get committed by accident. An existing .gitignore is never overwritten, and deleting it is all it takes to track pins in git instead.

### 日本語

- .jam の作業フォルダが、自分を git から外すようになった: .jam の中身すべてを無視する .gitignore が自動で置かれる（保存時に拡張が、フォルダ作成時に戻り Skill のスクリプトが置く）。ピンのセッションがプロジェクトの git status に出たり、うっかりコミットされたりすることがない。既存の .gitignore は決して上書きされず、ピンを git で管理したい場合はそれを削除するだけでよい。

## [1.3.0] - 2026-11-29

### English

- Labels can now be created on their own in the Pin Composer: type a name and press Create (or Enter) and the label exists immediately, selected and ready — create several fresh labels first, then pin them all in one Add Pin. Until now a label only came into existence at the moment a pin was added, so attaching two new labels to one location meant two rounds of pinning (with a risk of duplicating the first label's pin).
- Pin-less labels are listed in the WhatAbout: Pins view with a 0 count, so a label created by mistake can be deleted there with the existing Delete Label action.
- Labels created during a session are protected from the automatic pruning of empty labels until they gain a pin; labels still pin-less at the next startup are tidied away then.

### 日本語

- Pin Composer でラベルを単独で作れるようになった: 名前を入力して Create を押す（または Enter）と、ラベルがその場で存在し、選択された状態で使える — 新しいラベルを先にいくつか作っておき、1回の Add Pin で全部打てる。従来、ラベルはピンが追加された瞬間にしか存在しなかったため、1つの場所に新しいラベルを2つ付けるにはピンを2回打つ必要があった（最初のラベルのピンが重複する危険もあった）。
- ピンの無いラベルも WhatAbout: Pins ビューに 0 件として並ぶため、間違えて作ったラベルを既存の Delete Label 操作でそこで削除できる。
- セッション中に作られたラベルは、ピンが付くまで空ラベルの自動整理から守られる。次の起動時にもまだピンの無いラベルは、その時点で片付けられる。

## [1.2.0] - 2026-11-29

### English

- The Pin Composer now accepts multiple labels for one selection: label chips toggle, and pressing Add Pin creates one pin per selected label, so the same location can carry several concerns at once (for example A: wording worries and B: logic worries). A new label can be combined with existing ones. The pin format and the bundled Skills are unchanged — the editor, the Pins view and the return path already supported several pins on one location.

### 日本語

- Pin Composer が1つの選択範囲に対して複数のラベルを受け付けるようになった: ラベルのチップは切り替え式で、Add Pin を押すと選択したラベルごとにピンが1本ずつ作られるため、同じ場所に複数の関心事を同時に持たせられる（例えば A は文言の心配、B はロジックの心配）。新しいラベルを既存のラベルと組み合わせることもできる。ピンの形式と同梱 Skill は変更なし — エディタ、Pins ビュー、戻り経路はもともと1つの場所への複数のピンに対応していた。

## [1.1.1] - 2026-11-29

### English

- First-run offer: when the bundled Skills are not deployed anywhere yet, the extension now offers once at startup to deploy them to the personal folders (declining is remembered; the Install command stays available). In 1.1.0 a fresh install in a workspace without a legacy deployment got no deployment and no hint, so agents could not find the Skills.
- The Install / Update Skills commands are state-aware: no confirmation when nothing is deployed yet or when everything is already current (the message says so instead), and the overwrite warning appears only when edited files would actually be overwritten.

### 日本語

- 初回起動時の提案: 同梱 Skill がまだどこにも配置されていない場合、拡張は起動時に1回だけ、個人フォルダへの配置を提案するようになった（断ったことは覚えており、Install コマンドは引き続き利用できる）。1.1.0 では、旧来の配置がないワークスペースへの新規インストールで配置も案内もなく、エージェントが Skill を見つけられなかった。
- Install / Update Skills コマンドが状態を意識するようになった: まだ何も配置されていない場合や、すべて既に最新の場合は確認を出さず（代わりにメッセージでその旨を伝える）、上書きの警告は編集済みファイルが実際に上書きされる場合だけ表示される。

## [1.1.0] - 2026-11-29

### English

- The bundled Skills are now deployed to your personal skill folders (`~/.agents/skills/` for Copilot, `~/.kiro/skills/` for Kiro) instead of into each workspace: install once per machine, use them in every workspace, update them in one place. Per-workspace deployments made by 1.0.x are migrated automatically — unmodified copies are removed once the personal deployment is in place; edited copies are left with a warning.
- New command **Remove Bundled Skills**: deletes the deployed Skills from the personal folders (only files the extension itself deployed; edited files ask first). Run it before uninstalling — VS Code extensions cannot delete files on uninstall.
- The return Skill now points at the writer script in the personal skill folder.

### 日本語

- 同梱 Skill の配置先が、ワークスペースごとから個人のスキルフォルダ（Copilot 向け `~/.agents/skills/`、Kiro 向け `~/.kiro/skills/`）に変わった: マシンごとに1回入れれば、すべてのワークスペースで使え、更新も1か所で済む。1.0.x が行ったワークスペースごとの配置は自動で移行される — 個人フォルダへの配置が整った時点で未編集のコピーは取り除かれ、編集済みのコピーは警告とともに残される。
- 新コマンド **Remove Bundled Skills**: 個人フォルダから配置済み Skill を削除する（拡張自身が配置したファイルだけ。編集済みファイルは先に確認する）。アンインストール前に実行を — VS Code の拡張はアンインストール時にファイルを削除できない。
- 戻り Skill が、個人スキルフォルダにある書き込みスクリプトを指すようになった。

## [1.0.2] - 2026-11-29

### English

- Aligned `.vscodeignore` with the series template: CI workflows, helper scripts, design docs and lint/hook configs are no longer bundled into the VSIX. The package now contains only the runtime, the bundled Skills, and the store documents. First published release.

### 日本語

- `.vscodeignore` をシリーズのテンプレートに合わせた: CI ワークフロー、補助スクリプト、設計文書、lint/フック設定が VSIX に同梱されなくなった。パッケージに残るのは実行時ファイル、同梱 Skill、ストア向け文書だけである。初めて公開されたリリース。

## [1.0.1] - 2026-11-29

### English

- Fixed the release packaging: `package.json` now declares `vscode:prepublish`, so the release workflow builds the extension bundle before packaging. The 1.0.0 release run failed at the packaging step (missing `dist/extension.js`) before anything was published, so this version was never published either; there are no functional changes.

### 日本語

- リリースのパッケージングを修正した: `package.json` が `vscode:prepublish` を宣言するようになり、リリースワークフローがパッケージングの前に拡張のバンドルをビルドする。1.0.0 のリリース実行は、何も公開される前のパッケージングの段階（`dist/extension.js` の欠落）で失敗したため、この版も公開されていない。機能の変更はない。

## [1.0.0] - 2026-11-29

### English

First store release candidate.

- Everything from the 0.1–0.8 prototype rounds, hardened for release:
  labelled pins with a side-panel composer, two-way pointing via the bundled whatabout-send / whatabout-return Skills, rounds and source on every pin, end-of-line chips with unseen markers, anchor-based relocation, label ownership, persistent pins with tombstoned deletions, and a localised UI (Japanese / English).
- Security pass: pins can only point at workspace-relative paths (absolute paths and '..' segments are rejected in the JSON format, the Markdown sheet and the return script); pin notes are escaped before rendering in Markdown hovers; the return script refuses paths that escape the workspace.
- Store readiness: extension icon drawn to the series design grammar (common-design GUIDE: rounded square, white line work, one accent — Jam's own plum ground with a lavender accent point; motif: two pins converging on one shared point), MIT LICENSE file, categories and keywords, and a README in the series format (badges, centred language switch, anchored sections, English / Japanese). Screenshots and development fixtures are no longer bundled into the VSIX.
- View title tidy-up: the Start New Label button duplicated the pin composer's new-label chip and was removed from the view title; Copy Jam Sheet is now an icon button with a tooltip.

### 日本語

初のストアリリース候補。

- 0.1〜0.8 の試作ラウンドのすべてを、リリースに向けて堅牢化した:
  サイドパネルのコンポーザー付きのラベル付きピン、同梱の whatabout-send / whatabout-return Skills による双方向のポインティング、すべてのピンへの往復（round）と出どころ（source）、行末チップと未見マーカー、アンカーによる再配置、ラベルの所有権、墓石化した削除を伴うピンの永続化、ローカライズされた UI（日本語／英語）。
- セキュリティ対応: ピンが指せるのはワークスペース相対パスだけである（絶対パスと '..' の要素は、JSON 形式、Markdown シート、戻りスクリプトのすべてで拒否される）。ピンのメモは Markdown ホバーに描画される前にエスケープされる。戻りスクリプトはワークスペースの外へ出るパスを拒否する。
- ストア準備: シリーズのデザイン文法（common-design GUIDE: 角丸のスクエア、白い線画、アクセント1色 — Jam 独自のプラム色の地にラベンダー色のアクセントポイント。モチーフは1つの共有点に集まる2本のピン）に沿って描いた拡張アイコン、MIT LICENSE ファイル、カテゴリとキーワード、シリーズ形式の README（バッジ、中央の言語切り替え、アンカー付きセクション、英語／日本語）。スクリーンショットと開発用フィクスチャは VSIX に同梱されなくなった。
- ビュータイトルの整理: Start New Label ボタンはピン作成画面の新規ラベルチップと重複していたため、ビュータイトルから取り除いた。Copy Jam Sheet はツールチップ付きのアイコンボタンになった。

## [0.8.3] - 2026-11-29

### English

- Fix (again, properly): deleted pins could still come back on the first start after updating, because the stale return file left by an older version was merged once before being consumed. Three defences now: (1) deleting a pin, a label or the whole session records the pin ids as tombstones in pins.json, and tombstoned ids are never merged again, whatever file carries them; (2) at startup, a return file older than the last saved pins.json is consumed without merging — it has already been incorporated, so anything it lists that the session lacks was deleted on purpose; (3) the return script drops tombstoned pins when it rewrites return.json, and deleting also removes any return file still on disk.

### 日本語

- 修正（今度こそ正しく）: 更新後の初回起動で削除したピンがまだ戻ってくることがあった。旧版が残した古い戻りファイルが、消費される前に一度マージされていたためである。防御は3つになった: (1) ピン、ラベル、またはセッション全体を削除すると、ピン ID が pins.json に墓石として記録され、墓石になった ID はどのファイルに載っていても二度とマージされない。(2) 起動時、最後に保存された pins.json より古い戻りファイルはマージせずに消費される — 既に取り込み済みであり、そこに載っていてセッションに無いものは意図的に削除されたものである。(3) 戻りスクリプトは return.json を書き直す際に墓石のピンを落とし、削除時にはディスクに残っている戻りファイルも取り除く。

## [0.8.2] - 2026-11-29

### English

- Fix: deleted AI pins came back after an update or restart. Return files (.jam/return.json / return.md) were merged but never consumed, and merging dedupes by pin id — so once a pin was deleted, its id vanished from pins.json and the stale return file imported it again at the next start as if new (resolved pins and pruned labels returned the same way). Return files are now deleted after they are merged; the return script recreates the file on its next run.

### 日本語

- 修正: 削除した AI のピンが、更新や再起動の後に戻ってきていた。戻りファイル（.jam/return.json / return.md）はマージされるだけで消費されず、マージはピン ID で重複を排除する — そのためピンが削除されるとその ID が pins.json から消え、古い戻りファイルが次の起動時にそれを新しいものとして再び取り込んでいた（解決済みのピンや整理されたラベルも同じ経路で戻った）。戻りファイルはマージ後に削除されるようになった。戻りスクリプトは次の実行時にファイルを作り直す。

## [0.8.1] - 2026-11-29

### English

- Rename the pins view title from "WhatAbout Pins" to "WhatAbout: Pins" so it matches "WhatAbout: Pin Composer".

### 日本語

- ピンビューのタイトルを "WhatAbout Pins" から "WhatAbout: Pins" に改名し、"WhatAbout: Pin Composer" に揃えた。

## [0.8.0] - 2026-11-29

### English

- Localisation pass. View titles are now in English in every language ("WhatAbout Pins" / "WhatAbout: Pin Composer") — the composer's Japanese title sat badly next to "WhatAbout Pins". Everything inside the views (composer form, tree suffixes, notifications, confirmations) follows the VS Code display language: Japanese when the display language is Japanese, English otherwise. Manifest strings go through package.nls.json / package.nls.ja.json; runtime strings through a small dictionary keyed on the display language.

### 日本語

- ローカライズ対応。ビュータイトルはすべての言語で英語になった（"WhatAbout Pins" / "WhatAbout: Pin Composer"） — コンポーザーの日本語タイトルが "WhatAbout Pins" の隣で釣り合わなかったためである。ビュー内部のすべて（コンポーザーのフォーム、ツリーの接尾辞、通知、確認）は VS Code の表示言語に従う: 表示言語が日本語なら日本語、それ以外は英語である。マニフェストの文字列は package.nls.json / package.nls.ja.json を経由し、実行時の文字列は表示言語をキーとする小さな辞書を経由する。

## [0.7.1] - 2026-11-29

### English

- Fix: editor decorations could survive a pin deletion. When a label was pruned (its last pin deleted) or the session was cleared, the refresh loop only touched current labels, so the removed label's gutter badges and highlights were never cleared and stayed visible until the tab was switched. The refresh now clears every decoration type ever created.

### 日本語

- 修正: ピンの削除後もエディタの装飾が残ることがあった。ラベルが整理された（最後のピンが削除された）時やセッションが消去された時、更新ループは現在のラベルにしか触れなかったため、取り除かれたラベルの溝（ガター）バッジとハイライトが消去されず、タブを切り替えるまで表示され続けていた。更新は、これまでに作られたすべての装飾タイプを消去するようになった。

## [0.7.0] - 2026-11-29

### English

- Labels no longer outlive their pins. Deleting a label's last pin now removes the label itself (it no longer lingers in the composer chips or blocks its letter), and orphan labels from earlier sessions are pruned on restore.
- Labels can also be deleted deliberately: right-click a label in the Pins view (or hover for the trash icon) → Delete Label, which removes the label together with its pins after a confirmation.

### 日本語

- ラベルが自分のピンを置き去りにしなくなった。ラベルの最後のピンを削除すると、ラベル自体も取り除かれるようになった（コンポーザーのチップに残り続けたり、その文字を塞いだりしない）。以前のセッションで残った孤立ラベルは、復元時に整理される。
- ラベルを意図的に削除することもできる: Pins ビューでラベルを右クリック（またはホバーでゴミ箱アイコン）→ Delete Label で、確認のうえラベルをそのピンごと取り除く。

## [0.6.1] - 2026-11-29

### English

- Fix: pin actions were effectively invisible. Resolve Pin had no icon (so its hover button never rendered) and was contributed only to the `inline` group (so it never appeared in the right-click menu either). Resolve Pin now has a check icon and a context-menu entry alongside Delete Pin; both actions appear on hover and on right-click.

### 日本語

- 修正: ピンの操作が実質的に見えなかった。Resolve Pin にはアイコンがなく（そのためホバーボタンが描画されなかった）、`inline` グループにしか提供されていなかった（そのため右クリックメニューにも現れなかった）。Resolve Pin にチェックアイコンが付き、Delete Pin と並んで右クリックメニューの項目にも入った。両方の操作がホバーと右クリックの両方に現れる。

## [0.6.0] - 2026-11-29

### English

- Pins can now be deleted individually: hover a pin in the Pins view and click the trash icon (or right-click → Delete Pin). Until now the only options were resolving a pin (kept, greyed) or clearing the whole session — a wrongly placed pin had no way out.

### 日本語

- ピンを1本ずつ削除できるようになった: Pins ビューでピンにホバーしてゴミ箱アイコンをクリックする（または右クリック → Delete Pin）。従来、選択肢はピンを解決する（残してグレー表示）かセッション全体を消去するかだけであり、打ち間違えたピンに逃げ道がなかった。

## [0.5.0] - 2026-11-29

### English

- Pin creation now happens in one place: a "WhatAbout: ピンを打つ" composer form in the side panel. It live-shows the current editor selection, offers labels as chips plus a new-label name field in the same form, a note field, and one Add button. The right-click commands (Start New Label / Add Pin to Current Label) no longer open command-palette input boxes at the top of the window; they focus the composer instead, so the eyes stay in one place while pinning.

### 日本語

- ピンの作成が1か所で完結するようになった: サイドパネルの「WhatAbout: ピンを打つ」コンポーザーフォームである。現在のエディタの選択範囲をライブで表示し、ラベルはチップと、同じフォーム内の新規ラベル名フィールドで提示し、メモ欄と1つの Add ボタンを備える。右クリックコマンド（Start New Label / Add Pin to Current Label）は、ウィンドウ上部のコマンドパレットの入力欄を開かなくなり、代わりにコンポーザーへフォーカスする。そのためピンを打つ間、目線は1か所に留まる。

## [0.4.0] - 2026-11-28

### English

- AI pins are now impossible to miss. In a real trial, AI pins pointing at different locations (label E) were invisible next to the user's existing pins: gutter icons show only one badge per line, and nothing led the eye to the new pins.
- End-of-line chips: every label pinned on a line is rendered as text at the end of that line (e.g. `[C] [E]`), with a `●` while an AI pin on the line is still unseen. Labels stack instead of hiding each other.
- AI pins carry an unseen state: the Pins view shows a badge with the number of unseen AI pins, and the arrival notification gains a "ピンを見る" button that jumps straight to the first unseen pin. Revealing a pin marks it seen.

### 日本語

- AI のピンを見逃すことがなくなった。実機の試用では、別の場所を指す AI のピン（ラベル E）が利用者の既存のピンの隣で見えなかった: 溝（ガター）アイコンは1行に1つのバッジしか表示せず、新しいピンへ目を導くものがなかった。
- 行末チップ: 行に打たれたすべてのラベルが、その行の末尾にテキストとして描画される（例: `[C] [E]`）。行にまだ見ていない AI のピンがある間は `●` が付く。ラベルは互いに隠し合わずに積み重なる。
- AI のピンは未見の状態を持つ: Pins ビューには未見の AI ピンの件数を示すバッジが出て、到着通知には最初の未見ピンへ直接跳ぶ「ピンを見る」ボタンが付いた。ピンを表示すると、見たものとして記録される。

## [0.3.0] - 2026-11-28

### English

- Label ownership: a label belongs to whoever pinned under it first. AI pins can no longer be added to a label that holds user pins — in a real trial, AI findings returned under the user's label C and polluted the user's grouping. The return script now remaps such entries to a fresh label named `Re: <label> — <topic>` and reports the remap; the Skills' instructions state the rule as well. Reusing a label that holds only the AI's own pins is still allowed.

### 日本語

- ラベルの所有権: ラベルは、その下に最初にピンを打った人のものになる。そのため、利用者のピンがあるラベルには AI のピンを追加できなくなった — 実機の試用では、AI の指摘が利用者のラベル C の下に戻ってきて、利用者のグループ分けを汚していた。戻りスクリプトは、そうした項目を `Re: <label> — <topic>` という名前の新しいラベルへ付け替え、その付け替えを報告するようになった。Skill の指示にもこの規則が書かれている。AI 自身のピンだけがあるラベルの再利用は、引き続き可能である。

## [0.2.1] - 2026-11-28

### English

- On activation, existing `.jam/return.json` / `.jam/return.md` files are merged once, so AI pins written while the editor was closed (or just before the file watchers were ready) are no longer missed.

### 日本語

- 起動時に、既存の `.jam/return.json` / `.jam/return.md` ファイルが一度マージされる。そのため、エディタを閉じている間に（あるいはファイル監視の準備ができる前に）AI が書いたピンが取りこぼされなくなった。

## [0.2.0] - 2026-11-28

### English

- The canonical exchange format is now JSON (`.jam/pins.json`); the Markdown sheet remains as a human-readable export.
- Pins carry a `round` (which exchange they were created in) alongside their `source` (user / AI); both are shown in the tree and on hover, so AI pins read as "mine from an earlier round", not as new requests.
- AI pins are expected to carry a meaning note (what the location is: redundant, a sample, a decision needed); the note is what the hover shows.
- The return path now runs through a validating script bundled with the `whatabout-return` skill (`write-pins.mjs`): entries are checked against the real files, anchors are filled by the script, and bad entries are rejected individually instead of sinking the whole file. `.jam/return.json` is watched alongside the legacy `.jam/return.md`.
- Bundled Skills rewritten in English, with an explicit rule to always respond — and write pin notes — in the language the user is using.

### 日本語

- 正本の交換形式は JSON になった（`.jam/pins.json`）。Markdown シートは、人間が読むためのエクスポートとして残る。
- ピンは `source`（user / AI）と並んで `round`（どの往復で作られたか）を持つ。両方ともツリーとホバーに表示されるため、AI のピンは新しい要求としてではなく、「前の往復の自分のピン」として読める。
- AI のピンは意味メモ（その場所が何であるか: 重複、サンプル、判断が必要、など）を持つことになっている。そのメモがホバーに表示される。
- 戻り経路は、`whatabout-return` スキルに同梱された検証スクリプト（`write-pins.mjs`）を通るようになった: 項目は実ファイルに対して照合され、アンカーはスクリプトが埋め、悪い項目はファイル全体を沈めることなく個別に拒否される。`.jam/return.json` は、従来の `.jam/return.md` と並んで監視される。
- 同梱 Skill を英語に書き直し、常に応答し、ピンのメモも利用者が使っている言語で書くという規則を明示した。

## [0.1.0] - 2026-11-28

### English

- First prototype: labelled pins on code ranges, a Pins tree view, gutter badges and highlights.
- Jam sheet (Markdown) export/import via clipboard, and automatic import of AI pins from `.jam/return.md`.
- Bundled Skills (`whatabout-send` / `whatabout-return`) deployed into `.agents/skills/`, with automatic refresh on extension update (unmodified Skills only) and a manual update button.
- Anchor-based pin relocation with an honest "lost" state when a pin's text cannot be found.

### 日本語

- 初のプロトタイプ: コード範囲へのラベル付きピン、Pins ツリービュー、溝（ガター）バッジとハイライト。
- クリップボード経由の Jam シート（Markdown）のエクスポート／インポートと、`.jam/return.md` からの AI ピンの自動取り込み。
- 同梱 Skill（`whatabout-send` / `whatabout-return`）を `.agents/skills/` へ配置した。拡張の更新時の自動リフレッシュ（未編集の Skill のみ）と、手動の更新ボタン付き。
- アンカーによるピンの再配置。ピンのテキストが見つからない場合は、正直な「lost（行方不明）」状態になる。
