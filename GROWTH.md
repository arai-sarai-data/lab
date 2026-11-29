# 成長担当の手順書（毎週の定期タスクが読む）

このリポジトリは「洗いざらい研究所」。公開データ（論文・特許・統計など）を組み合わせて、まだ誰も並べていない順位を出すサイトを、自動で増やし、自動で直し続ける。

- 公開URL: https://arai-sarai-data.github.io/lab/
- 収集・生成・自己点検・公開は GitHub Actions（`.github/workflows/factory.yml`）が毎週月曜 3:23（日本時間）に自動で行う。`factory/` を変更して push しても、作り直して公開する。新しいサイトのデータは `--missing` で自動的に集める。
- 成長担当（Claude の定期タスク）の仕事は、機械にはできない判断：**疑う・直す・新しい切り口を作る・やめる**。

## 守ること

1. 使うのは公開データだけ。各データの利用規約・ライセンスを守り、出典を必ず書く。有料サービス・有料APIは使わない。APIキーが要るものは無料のものに限り、キーが無くても動く（そのサイトだけ止まる）作りにする。
2. 匿名を守る。作者名は「洗井 浚」（X: @arai_sarai_data、GitHub: arai-sarai-data）だけ。本名や別アカウント（sukaruman02）を出さない・使わない。
3. 事実だけを書く。刺激的な切り口はよいが、数字の意味を盛らない。順位には「数え方」を必ず添える。個人（私人）を晒す切り口は作らない。国・団体・企業は同じ基準で扱う。
4. AIっぽさを消す。絵文字、グラデーション、「〜を徹底解説」「驚きの」などの決まり文句を使わない。
5. 多言語（ja / en / zh / ko / es）。新しいサイトも全言語を埋める（自己点検で翻訳漏れはエラーになる）。

## 毎週の手順

1. **状況を見る**：Actions の直近の実行（成功・失敗）、`data/critic.json`（自己点検）、`data/*/status.json`（収集の失敗・費用）を読む。
2. **直す**：エラー・要確認があれば原因を調べて直す（数え方の誤り、分母が小さすぎる国の除外、APIの仕様変更など）。数字の誤りの修正は新サイトより優先。
3. **疑う**（自己批判）：公開中のサイトを開き、次の観点で 0〜5 点をつけて `GROWTH-LOG.md` に1行ずつ記録する。
   - 正確さ（数字を出典で2つ以上抜き取り確認したか）／意外性（見出しを見て「えっ」となるか）／わかりやすさ（スマホで3秒で何の順位かわかるか）／更新価値（毎週見る理由があるか）／共有されやすさ（Xの1投稿で伝わるか）／公正さ（特定の対象だけ不利な数え方になっていないか）
   - 合計が低いものは、見出し・切り口・並べ方を変える。2回続けて低いものは `meta.disabled = true` で止める（データは残す）。
4. **増やす**：`ideas.json` から、点数（新規性×意外性×データの取りやすさ×社会的意味）が最も高く、`status: "todo"` のものを1つ選んで作る。思いついた新しい案も `ideas.json` に足す（毎回2件以上）。世の中の話題（ニュース、季節、選挙、学会、ノーベル賞の時期など）に合わせて順番を入れ替えてよい。
5. **確かめる**：反映後（Actions 完了後）に公開サイトで表示・数字・各言語・スマホ幅を確認する。壊れていたら直前の版に戻す。
6. **報告**：SendUserMessage で日本語で短く。(a) Actions と自己点検の結果、(b) 直したこと、(c) 新しく作ったサイト、(d) そのままXに貼れる投稿文を1〜2案（投稿は自分ではしない）、(e) 人の対応が必要なこと。

## サイトの作り方

`factory/sites/<id>.mjs` を1ファイル足すだけ。`research-value.mjs` が見本。

```js
export const meta = { id, order, title:{ja,en,zh,ko,es}, tagline:{...}, sources:[{name,url}], method:{...} };
export async function collect() { /* 公開APIから集めて JSON を返す（lib.mjs の oaGroupAll / worldBank / getJSON を使う） */ }
export function build(raw) { return { period:{...}, stats:{...}, views:[{ id, title, desc, columns, rows, sort:{key,dir}, highlight:'JP' }] }; }
export function headlines(out, countryName) { return { ja:[...], en:[...], ... }; } // 事実だけの短い見出し
export function selfCheck(out, add) { /* サイト固有の点検。おかしければ add('error'|'warn', '理由') */ }
```

- 列の type: `text`（`link` で行のURL列を指定可）, `country`（ISO2。各言語の国名に自動で変わる）, `i18n`（{ja,en,…} の値）, `num`, `pct`（`signed`, `digits`, `bar`）。
- 行には必ず一意の `key` を入れる（前回からの順位変化 ▲▼ に使う）。
- 手元確認：`node tools/mock-data.mjs` は見本2サイトの模擬データ。新サイトは `node factory/run.mjs collect --only=<id>` → `build` で確かめる（作業環境から外部APIに届かないときは、ブラウザで API の応答の形を確かめてから書く）。

## ファイルの更新方法（arai-sarai-data でログインしたアプリ内ブラウザ）

GitHub のアップロード画面（例 `https://github.com/arai-sarai-data/lab/upload/main/factory/sites`）を開き、ページ内の JavaScript で `new File([...])` を作って DataTransfer で `input[type=file]` に入れ、change を発火、日本語のコミットメッセージを入れて「Commit changes」を押す。既存ファイルを直すときは `https://api.github.com/repos/arai-sarai-data/lab/contents/<path>?ref=main`（`Accept: application/vnd.github.raw`, `cache:'no-store'`）で最新を取り、文字列置換して同じ方法で上書きする。置換の目印が1か所だけ一致することを確かめる。ページの `meta[name=user-login]` が `arai-sarai-data` でなければ作業しない。

パスワード入力・人間確認・確認コードが要る場面では、その手前で止めて報告する。
