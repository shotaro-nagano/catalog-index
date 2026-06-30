# Catalog Index

業種別のサンプルサイトを「めくって体験する」カタログ。Claude Design プロジェクト
`Catalog Index`（`e0ca6a61-d2ba-4452-b844-5b2920c4e5dc`）から取り込んだ静的サイトです。

`Catalog Index.dc.html` が入口で、Vue 風 (`{{ }}`) のリアクティブテンプレートを内蔵した
**自己完結型の HTML**（外部依存は Google Fonts のみ）。各業種の実例サイト（`sites/` 配下、54点）を
iframe プレビューで読み込みながら、カタログのように閲覧できます。

## 構成

| パス | 内容 |
| --- | --- |
| `Catalog Index.dc.html` | 入口。カタログ本体（索引・プレビュー・ページめくり） |
| `index.html` | `Catalog Index.dc.html` へのリダイレクト |
| `support.js` | カタログのランタイム補助スクリプト |
| `sites/` | 業種別の実例サイト（`*.dc.html`、54点） |
| `showcase/` | ショーケース表示（`index.html` ＋ `sites/` ＋ `thumbs/`） |
| `design_handoff_site_catalog/` | デザインハンドオフ用の資料・画像 |
| `images/`, `uploads/` | 画像アセット |
| `scraps/` | 制作過程のスクラップ |

## ローカルでの表示

`Catalog Index.dc.html` は iframe で兄弟ファイルを読み込むため、`file://` ではなく
**HTTP 配信**で開く必要があります。

```bash
# このディレクトリで
python -m http.server 8080
# ブラウザで http://localhost:8080/ を開く（Catalog Index にリダイレクト）
```

## 由来

Claude Design からエクスポートした `.dc.html` 群をそのまま取り込んでいます。
`.dc.html` は単体でブラウザ描画できる自己完結型フォーマットです。
