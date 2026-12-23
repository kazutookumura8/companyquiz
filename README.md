# 企業研究クイズ

就活の企業研究を4択クイズで進めるスマホ向けアプリです。URLを開くだけで使え、ホーム画面に追加すると普通のアプリのように開けます。

- 三井不動産 106問、三菱地所 106問、業界・2社比較 36問（計248問、写真37枚）
- 会社別・ジャンル別・カスタム（混合、間違い優先、★、形式、難しさ）で出題
- 回答の記録は、使っている端末のブラウザに保存されます（サーバーには送りません）

## 手元のPCで動かす

```powershell
node tools/serve.mjs
```

起動したら http://localhost:8770 を開きます。`index.html` を直接ダブルクリックしても動きません。

## 公開する（GitHub Pages・無料）

最初の1回だけ行います。公開すると、URLを知っている人は誰でも開けます（検索には出ない設定です）。

1. GitHub Desktop で「File → Add local repository」からこの `companyquiz` フォルダを選び、表示される「create a repository」を押す
2. 「Publish repository」を押す。「Keep this code private」のチェックは外す（無料プランでPagesを使うため）
3. GitHub のリポジトリのページで「Settings → Pages」を開き、Branch を `main`、フォルダを `/ (root)` にして保存する
4. 1〜2分待つと `https://ユーザー名.github.io/companyquiz/` で開ける

### 友人への送り方

LINEで送るときは、URLの最後に `?openExternalBrowser=1` を付けてください。LINEの中ではなく、SafariやChromeで開きます。

```
https://ユーザー名.github.io/companyquiz/?openExternalBrowser=1
```

開いたら、先にホーム画面へ追加してもらうのがおすすめです。

- iPhone: Safariの共有ボタン →「ホーム画面に追加」
- Android: Chromeのメニュー →「ホーム画面に追加」または「アプリをインストール」

iPhoneのSafariは、ホーム画面に追加していないサイトの記録を、7日間使わないと消すことがあります。また、Safariとホーム画面のアプリでは記録が別々になります。

## 更新する

ファイルを直して GitHub Desktop で「Commit to main」→「Push origin」を押すだけです。1〜2分後、友人がアプリを開いたときに自動で反映されます。友人の回答記録は消えません。

公開前に点検を実行してください。`×` が出たら直してから公開します。

```powershell
node tools/validate.mjs
```

### 問題を追加・修正する

`data/` の中の会社ごとのファイルを編集します。`questions` に次の形で1問ずつ足します。

```json
{
  "id": "mf-biz-015", "genre": "business", "level": 2,
  "q": "問題文",
  "correct": ["正解"],
  "wrong": ["不正解1", "不正解2", "不正解3"],
  "exp": "解説",
  "tip": "面接・ESのヒント（なくてもよい）",
  "image": "mf-hibiya",
  "src": ["office"], "asOf": "2026年3月期"
}
```

| 項目 | 説明 |
|---|---|
| `id` | 他と重ならない番号。**回答記録と結び付いているので、公開後は変えない** |
| `genre` | `companies.json` にあるジャンルの id |
| `level` | 1 基本 / 2 標準 / 3 発展 |
| `correct` / `wrong` | 合わせて4個。並び順は出題のたびに入れ替わる |
| `src` | 同じファイルの `sources` にある出典の名前 |
| `tip` `image` `asOf` | 不要なら行ごと省く |

形式は書き方で自動的に決まります。

- 一問一答: `correct` が1個
- 一問多答: `correct` が2個か3個（問題文は「〜をすべて選ぼう。」）
- 穴埋め: 問題文に `【　　】`（全角スペース2つ）を入れる

答えの内容が大きく変わる修正では、新しい `id` にすると、友人にも未回答の問題として出ます。

### 会社を追加する

1. `data/` に新しいファイルを作る（例 `sumitomo-realty.json`。中身は `{ "sources": {}, "questions": [] }` の形）
2. `data/companies.json` の `decks` に1行足す

```json
{ "id": "sumitomo-realty", "name": "住友不動産", "short": "住友", "file": "sumitomo-realty.json", "color": "#2f6b3c" }
```

ホーム、カスタム、問題一覧、成績には自動で加わります。ジャンルを増やすときは、同じファイルの `genres` に足します。

### 写真を追加する

1. `img/` に写真を入れる（横幅960pxくらいまで）
2. `data/images.json` に、作者・ライセンス・元ページを書く
3. 問題の `image` にその名前を書く

使ってよいのは、自分で撮った写真か、Wikimedia Commons のように再利用が許可された写真だけです。企業サイトの写真は使えません。

## 年に数回見直すところ

- 決算の数字（ジャンル `ir`）: 5月の本決算のあと。今は2026年3月期の数字です
- 社長・従業員数・拠点数、Torch Tower の高さや完成時期

## 権利について

個人が公開情報をもとに作った学習用アプリで、各社とは関係ありません。写真の作者とライセンスは、アプリの「成績 → 写真と出典について」に載せています。
