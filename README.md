# Kaname（要）

ホームページとLPを、色見本帖のようにめくって選ぶカタログです。「要」は扇を1点で留める金具のこと。
ビルド不要の静的サイトで、`main` に push すると Vercel（https://kaname-sites.vercel.app）へ反映されます。

## サイトを差し替える・追加する

1. `js/sites.js` を編集する。1行が1サイトです。
   - 制作したサイトは `works` に足す
   - 参考サイト（`samples`）は非表示。載せるときは `SHOW_REFERENCES` を `true` にする
   - `color` は札の持ち手の色。そのサイトを象徴する色を1つ選ぶ
   - 最初に見せるサイトと順番は `pinned` で決める
   - 埋め込みを禁止しているサイトは `"embed": false` を付ける（別タブで開く）
2. 札の絵を撮る。`thumbs.webp` の並びはデータの順番と対応しているので、**消した・並べ替えただけのときも必ず実行する**。

```bash
cd tools
npm install              # 初回だけ
node shots.mjs           # 画像がまだないサイトを撮る
node shots.mjs gym       # 撮り直すときは id を指定する
```

## 手元で見る

```bash
python3 -m http.server 8080   # http://localhost:8080/
```

## 構成

| パス | 内容 |
| --- | --- |
| `index.html` / `css/` / `js/main.js` | ページ本体。文字、一覧、サイト表示 |
| `js/deck.js` | 見本帖の 3D（three.js） |
| `js/sites.js` | 掲載サイトのデータと分類 |
| `js/order.js` | 見本帖に並べる順番 |
| `js/loader.js` | 読み込み画面 |
| `assets/` | 札の絵（`shots/`）と、その縮小版をまとめた `thumbs.webp` |
| `sites/` / `images/` | 参考サイトの実体 |
| `tools/` | 札の絵を撮る道具（公開対象外） |
| `showcase/` | 以前のショーケース（カタログからはリンクしていない） |
| `design_handoff_site_catalog/` | 旧デザインの資料 |
