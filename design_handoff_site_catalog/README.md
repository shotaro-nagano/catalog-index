# Handoff: Site Catalog（業種別サイト・ショーケース）

## Overview
業種別の「Web制作ショーケース／カタログ」です。表紙（エディトリアルなブックカバー）から一覧を開き、10ジャンル × 各20件＝**200件**のブランドカードを閲覧。カードをクリックすると、そのブランドの**実物の仮サイト**が全画面オーバーレイで開きます。仮サイトは「ジャンル専用テーマ」で配色・フォント・世界観・コピー・構成が切り替わります。

用途: 制作実績ギャラリー／業種別テンプレート提案／デザインの幅を見せるポートフォリオ。

## About the Design Files
このバンドル内のファイルは **HTMLで作られたデザイン参照（プロトタイプ）** です。本番コードとしてそのまま流用する前提ではありません。狙いは、これらのHTMLデザインの**見た目・挙動を、対象コードベースの既存環境（React / Next.js / Vue / SwiftUI など）で再現する**こと。既存環境がない場合は、プロジェクトに最適なフレームワークを選んで実装してください。

> 技術メモ: 元ファイルは社内独自の軽量ランタイム `support.js` を用いた「Design Component（`.dc.html`）」形式です。本番では **このランタイムに依存せず**、テンプレート部＝マークアップ、ロジッククラス＝コンポーネントのstate/handlerとして読み替え、通常のコンポーネントに移植してください。`{{ x }}` はデータバインディング、`<sc-for>` はリスト描画、`<sc-if>` は条件描画、`class Component extends DCLogic` の `state` / `renderVals()` は通常のReact等のstate / 描画値に対応します。

## Fidelity
**High-fidelity（hifi）**。最終的な配色・タイポ・余白・アニメーションまで作り込み済みです。既存ライブラリ／デザインシステムを使いつつ、見た目を忠実に再現してください。

## アーキテクチャ（全体像）
3層構成です。

1. **カタログ（`Catalog Index.dc.html`）** — 表紙 → 一覧グリッド → サイトビューア（iframeオーバーレイ）。ブランドデータ（`DATA` 配列・200件）と、ジャンル別の「カバー描画関数」「サイトURL生成」を内包。
2. **サイトエンジン（`sites/site.dc.html`）** — 1ファイルで**全10ジャンルをテーマ切替**する汎用サイト。URLクエリ `?gn=<genre>&bn=<brand>&bt=<tagline>&ac=<accentHex>&sd=<seed>` を読み、`THEME[genre]`（配色・フォント・ヒーロー背景）と `C[genre]`（コピー・セクション内容）を適用してフル尺のマーケサイトを描画。
3. **旗艦サイト（6件・個別実装）** — `sites/` 内の固有ファイル。各ジャンルの“作り込み見本”。`DATA` の該当ブランドは `bespoke` フィールドでこの固有ファイルを指す。
   - `Aoyama Coffee Roasters.dc.html`（飲食）
   - `Kanda Soba House.dc.html`（飲食・和）
   - `Tsubame Metal Works.dc.html`（製造）
   - `Aozora Systems.dc.html`（IT/SaaS）
   - `Nagi Hair Salon.dc.html`（美容）
   - `Kiritani Architects.dc.html`（建築）

カードのリンク先決定（カタログ `siteUrl()` 相当のロジック）:
```js
function siteUrl(card){
  if (card.bespoke) return encodeURI(card.bespoke);      // 旗艦は固有ファイル
  const q = new URLSearchParams({ gn:card.genre, bn:card.title, bt:card.tagline, ac:card.accent, sd:String(card.seed||0) });
  return 'sites/site.dc.html?' + q.toString();           // それ以外はエンジン
}
```
> 注意: プレビュー環境はキャッシュ無効化のため `?t=` を付与するため、クエリ名に `t` `g` 等の短名は使わず `gn/bn/bt/ac/sd` を使用しています。本番でも汎用的な命名 or ルーティングのパスパラメータ（例 `/site/[genre]/[brandId]`）推奨。

## Screens / Views

### 1. 表紙（Cover）
- **Purpose**: 入口。クリックで一覧へ。
- **Layout**: 全画面ブリード。中央寄せの本文ブロック（左右 `clamp(34px,6.5vw,96px)` パディング、`max-width:min(1500px,100%)`）。上：ランニングヘッダー（`Nº 2026` / `SHOWCASE — INDEX`）、中：特大ワードマーク、下：CTA＋索引ストリップ。
- **Components**:
  - 特大ワードマーク「Catalog」=塗り、「Index」=アウトライン（`-webkit-text-stroke:1.4px var(--accent)`）。font: **Fraunces** 600/500、`font-size:clamp(3.4rem,13vw,11rem)`、`line-height:.86`、`letter-spacing:-.035em`。
  - 四隅トンボ（13×13px、`border` 1px accent、opacity .5）、右端に小口ストライプ（`repeating-linear-gradient(90deg,var(--line) 0 1px,transparent 1px 5px)`）。
  - 紙テクスチャ（SVG fractalNoise, opacity .05, mix-blend-mode:overlay）＋ビネット。
  - CTAボタン「カタログをひらく →」: `background:var(--accent); color:var(--bg); padding:16px 28px; border-radius:2px; font-weight:700`。
  - 開く演出: 本が扉のように `rotateY(-108deg)`（左綴じ）して一覧へ。`transition:transform 1200ms cubic-bezier(0.76,0,0.24,1)`。

### 2. 一覧（Catalog Grid）
- **Purpose**: 200ブランドをジャンル別に閲覧・遷移。
- **Layout**:
  - 上部 sticky フィルターバー（高さ可変、`padding:15px 30px`、`border-bottom:1px solid var(--line)`）: ワードマーク「Catalog Index 索引」＋業種タブ（横スクロール、両端フェードマスク）。アクティブタブは下線が `scaleX` でアニメ。
  - グリッド: `display:grid; grid-template-columns:repeat(auto-fill,minmax(min(100%,288px),1fr)); gap:26px`。1ページ **12件**、ページャ（◁前へ / ドット or P.x/y / 次へ▷）。ページ数>9ならドット非表示。
  - 右端固定: カラーテーマ・スウォッチ（縦並び、4種: 墨/生成/漆/白磁）。
  - スクロール誘導（右下「SCROLL」縦書き＋光点）/ 非PCで「TOPへ戻る」円形ボタン（外周プログレスリング＋リップル）。
  - カスタムカーソル（PC・幅1024px以上のみ、`mix-blend-mode:difference`、ホバーで拡大して「ひらく」表示）。
- **カード Components**（`aspect-ratio:3/4` のカバー＋下にタイトル/業種タグ）:
  - カバー背景: ジャンル別 procedural（後述 `coverFor`）＋ブランドaccentで着色。中央にモノグラム（社名頭文字、Fraunces 600, `4.4rem`、暗色カバーは淡色文字＋影／明色カバーはaccent）。
  - ホバー: カード `translateY(-10px)`、`box-shadow:0 22px 48px var(--shadow), 0 0 36px -10px var(--accent)`、カバーがゆっくりドリフト（`coverDrift` 6.5s）＋光のスイープ（`coverSheen` 2.6s）＋モノグラムが呼吸（`glyphBreath` 3.4s）＋右上ドッグイヤー（角めくれ）＋「→ サイトを見る」ラベル。
  - No.ラベル: Space Mono `.72rem`、`letter-spacing:.08em`。
  - タイトル: **Shippori Mincho** 600 `1.0625rem`。業種タグ: ピル（`border:1px solid var(--line); border-radius:999px; padding:3px 11px`）。
  - 出現アニメ: 左から `cardIn`（blur+translateX+回転の着地バウンド）、`stagger = index*110ms`。
- **入場アニメ**: フィルター変更/ページ送りで再スタッガー。

### 3. サイトビューア（Overlay）
- 全画面 `position:fixed; inset:0; z-index:90; background:var(--bg)`。上部バー（◁ 一覧へ / 中央にブランド名＋タグライン / 右に PREVIEW インジケータ）。本体に `iframe`（サイトを読み込み）。読み込み中はスピナー。
- 開閉は `transform: translateY(2%→0)` のスライド。**opacityは即時切替（トランジションに依存させない）** — 後述「アニメーション実装の注意」参照。

### 4. サイトエンジンの各サイト（`sites/site.dc.html`）
全ジャンル共通の構成、テーマで見た目が変わる:
`nav（固定・スクロールでsolid化）` → `hero（kicker / 特大見出し heroA+<em>heroB</em> / sub / CTA×2 / 浮遊ブロブ×2）` → `marquee（流れるテキスト帯）` → `about（左右スライドイン: 標語＋本文）` → `feature（3カード, scale-in）` → `show（ジャンル別の一覧: メニュー/実績/客室/料金/診療科目…）` → `stats（4指標）` → `cta（accent塗りのボックス）` → `footer`。

## Interactions & Behavior
- **ナビ**: スクロール `> 40px`（SaaSは30px）で `nav` に `.solid` 付与（背景ブラー＋影＋パディング縮小）。モバイルはハンバーガー→全画面ドロワー。
- **アンカー遷移**: `html{scroll-behavior:smooth}`。
- **カード→サイト**: クリックで `body{overflow:hidden}`、オーバーレイ表示、`iframe.src` 設定。「一覧へ」で逆。
- **ページ送り（旗艦カタログ）**: 物理ページめくり（ドラッグ追従→離して移動量でスナップ、`rotateY` 3D）。`←/→` キー、`◁前へ ▷次へ`。1ページ目で前へ＝表紙へ戻る。`prefers-reduced-motion` で簡略化。
- **アニメーション一覧**（duration / easing）:
  - hero entrance: `heroRise`（transformのみ）1s `cubic-bezier(.16,1,.3,1)`、要素ごとに `animation-delay` 段階化。
  - scroll reveal: `animation-timeline: view(); animation-range: entry 3% cover 32%` で `rvU/rvL/rvR/rvS`（上/左/右/scale）。
  - marquee: `marq` 22s linear infinite（`translateX(0→-50%)`、中身は2回繰り返し）。
  - floating blob: `float` 9s ease-in-out infinite（`translateY ±26px`）。
  - card hover/cover: `coverDrift` `coverSheen` `glyphBreath`（上述）。
- **レスポンシブ**: モバイルファースト。`grid-template-columns:1fr` を基本に、`@media(min-width:680/760/880/920px)` で多段化。タイポは全て `clamp()` 流体。ナビリンクは `≥880px` で表示、未満はハンバーガー。

## ⚠️ アニメーション実装の注意（重要）
プロトタイプの実行環境では、**時間ベースのCSSアニメーション/トランジションが凍結し得る**という制約があり、それを避ける設計にしています。本番の通常ブラウザでは時間ベースでも問題なく動きますが、移植時は意図を踏襲してください:
- **opacityを0で隠し、JS/クラス付与で見せる」方式は不採用**。「初期表示は可視」を担保。
- **ヒーロー入場は transform のみ**（opacityは常に1）。万一アニメが走らなくてもコンテンツは見える。
- **スクロール演出は `animation-timeline: view()`**（スクロール進行駆動）。未対応ブラウザでは `animation:... both`（duration未指定＝即終端状態）で**可視にフォールバック**。
- **オーバーレイ/スピナーの表示切替は opacityトランジションに依存させず**、`opacity` 即時 or `display` 切替＋`transform` のみトランジション。
（本番がReact等なら、IntersectionObserver + state でreveal管理に置き換えてもOK。その場合も「初期可視・JS失敗時も見える」を守る。）

## State Management
- **Catalog**: `stage('cover'|'catalog')`, `theme`, `filter(業種)`, `page`, `flip(ページめくり)`, `hoverId/focusId`, `siteOpen/siteCard/siteLoading`, `scrolled/hideHint/showTop`, `cursorBig`, `reduced(prefers-reduced-motion)`, `useCursor`。
- **Site engine**: `scrolled`, `menu(ドロワー開閉)`。テーマ/コピーはURLクエリから `componentDidMount` で確定（再レンダー不要の定数）。
- **データ取得**: なし（静的）。本番ではブランド一覧をAPI/CMS化し、`genre/name/tagline/accent/seed/bespoke?` を返す想定。

## Design Tokens

### カラーテーマ（カタログ・4種, CSS変数で全置換）
| theme | --bg | --surface | --ink | --sub | --line | --accent | --shadow |
|---|---|---|---|---|---|---|---|
| sumi(墨) | #F2F3F0 | #FFFFFF | #191A1D | #6B6E73 | #E3E4E0 | #243A6B | rgba(20,22,30,.14) |
| kraft(生成) | #E7E0D2 | #F6F1E8 | #2A2620 | #7A7363 | #D8CFBE | #42502E | rgba(60,50,30,.16) |
| urushi(漆) | #15151A | #1F1F26 | #F0EEE8 | #A7A39B | #2C2C34 | #C7A24A | rgba(0,0,0,.5) |
| gallery(白磁) | #FAFAFA | #FFFFFF | #14181C | #646A70 | #ECEDEF | #1E50E6 | rgba(15,20,30,.12) |
既定テーマ = **urushi（漆・ダーク×真鍮金）**。

### ジャンル定義（業種ラベル・代表accent・候補accent群）
`cafe飲食 / craft製造 / salon美容 / tech-IT / arch建築 / clinic医療 / estate不動産 / fashionファッション / travel旅行 / artアート`
代表accent: 飲食#B4502A 製造#3FB6C8 美容#B07A68 IT#3B6BFF 建築#2A2A28 医療#2C9CA8 不動産#9A7B4A ファッション#A03050 旅行#1E88C4 アート#E0533B。各ジャンルは候補accent 5色から `seed % 5` で選択。

### ジャンル別テーマ（サイトエンジン `THEME`）
各 `{bg, surface, ink, sub, line, fontHead, fontBody, headWeight, emStyle, dark, heroBg, 角丸群}`。代表値:
- cafe: bg#F4EDE2 ink#2A1B12 head=**Fraunces**(italic em) heroBg=暖色暗グラデ
- craft: bg#0F1317 ink#E7EDF1 head=**Space Grotesk** 角丸2-8px heroBg=暗スチール
- salon: bg#F2E7E0 ink#2E2522 head=**Playfair Display**(italic) btn=999px
- tech: bg#F6F8FD ink#101A33 head=**Plus Jakarta Sans** 角丸16px heroBg=青紫メッシュ
- arch: bg#F0F0EC ink#141413 head=**Archivo**900 角丸2px heroBg=暗＋斜線
- clinic: bg#F1FAFB ink#123A40 head=**Zen Maru Gothic**(丸ゴ) btn=999px
- estate: bg#F3EEE4 ink#2A241B head=**Cormorant Garamond**(italic) heroBg=夜景暗
- fashion: bg#FFFFFF ink#121212 head=**Bodoni Moda**(italic) 角丸0 heroBg=漆黒
- travel: bg#F2FAFF ink#0E3A52 head=**Outfit** 角丸18px heroBg=ビビッド青
- art: bg#EDEDE9 ink#141414 head=**Syne** heroBg=コニックグラデ
body共通=**Zen Kaku Gothic New**、ラベル=**Space Mono**。`--acc` はブランドaccentで上書き、`--accink` は明度で黒/白自動判定。

### procedural カバー（カタログ `coverFor(genre, accent)`）
ジャンルごとに layered CSS background（radial/repeating-linear/conic グラデ＋accent着色）。例: cafe=暖色放射＋同心円、craft=暗＋方眼、salon=ブラッシュ放射＋アーチ、tech=2点グラデメッシュ、arch=明＋斜線、clinic=爽やか放射、estate=暗＋柱状線、fashion=漆黒＋斜め、travel=上部ビビッド＋水平影、art=コニック分割。暗色ジャンル集合 `DARKG = {cafe,craft,estate,fashion,travel,art}`。

### タイポ・スケール
見出し `clamp(1.9rem,5.5vw,3.3rem)`〜ヒーロー `clamp(2.7rem,8.5vw,5.6rem)`。本文16px/`line-height:1.8`。ラベル `.7rem letter-spacing:.22em`。セクション余白 `clamp(64px,10vw,124px)`。コンテナ `max-width:1180px; padding:0 24px`。
角丸: カード `var(--crad)`（2〜18px）、ボタン `var(--btnrad)`、ブランドドット `var(--brad)`。影は各テーマの `--shadow` 系。

## Assets
- `images/thumb-*.png`（6点）: 旗艦6ブランド用のサムネ（Canvas生成のオリジナル・グラフィック。実写ではない）。
- `images/<brand>-hero.png` / `-detail.png`: 旗艦6サイトのキービジュアル/ディテール（同じくCanvas生成）。
- サイトエンジン（200件側）は**画像を使わずCSSグラデ/図形のみ**で構成。
- 実写を入れる場合は、ヒーロー/ギャラリー枠を `<img>` または画像スロットに差し替え可能（枠のアスペクト比は各CSS参照）。
- フォントは Google Fonts（上記ファミリー）。アイコンは最小限のインラインSVG（線アイコン）と記号。**絵文字不使用**。

## Files
- `Catalog Index.dc.html` — カタログ本体（表紙/一覧/オーバーレイ/200件データ/ジャンル定義/カバー描画/テーマ）。
- `sites/site.dc.html` — 全10ジャンル対応サイトエンジン（`THEME`＝デザイン, `C`＝コピー）。
- `sites/Aoyama Coffee Roasters.dc.html` ほか旗艦6サイト（各ジャンルの作り込み見本）。
- `sites/support.js` / `support.js` — プロトタイプ用ランタイム（**移植不要**。読み替えの参考のみ）。
- `images/` — 旗艦サイトの画像。

## 実装の進め方（推奨）
1. ルーティング: `/`（カタログ）, `/site/:genre/:brandId`（エンジン相当）, 旗艦は専用ルート or 同エンジンに上書きコンテンツ。
2. データ: ブランド一覧を型付け（`{ id, no, title, genre, industry, tagline, accent, seed, bespoke? }`）。
3. テーマ: `THEME`/`C` を設定オブジェクト or CSS変数テーマとして移植。`--acc` をブランドごとに注入。
4. コンポーネント分割: `CoverCard`, `FilterBar`, `ThemeRail`, `SiteOverlay`, サイト側 `Nav/Hero/Marquee/Feature/Showcase/Stats/CTA/Footer`。
5. アニメーション: 上記「注意」を厳守（初期可視・transform/scroll駆動・JS失敗時フォールバック）。
