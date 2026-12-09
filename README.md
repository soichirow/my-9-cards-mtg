# 私を作ったマジック9枚

MTGカードを選んで、あなたを表す9枚を共有しよう。

## サイトURL

- **メイン（so1ro.com / 動的OGP対応）**: https://9cards.so1ro.com/ （英語版: https://9cards.so1ro.com/en）
- **従来URL（GitHub Pages・引き続き稼働）**: https://soichirow.github.io/my-9-cards-mtg/ （英語版: https://soichirow.github.io/my-9-cards-mtg/en.html）

> 既存の GitHub Pages URL は外部リンク互換性のため変更・リダイレクトせず維持します。検索エンジン向けの正規URL（`canonical`）と OGP は `https://9cards.so1ro.com/` に寄せています。

## つかいかた

1. 空きスロットをタップして検索モーダルを開く
2. カード名を入力して検索（日本語・英語対応）
3. 検索結果からカードを選択してスロットに配置
4. 9枚すべて選んだら共有！

### 便利な機能

- **ドラッグ&ドロップ** — カードの並び順を入れ替え
- **他Ver** — 同じカードの別イラスト・別セットに変更
- **リンクをコピー / SNS共有** — 選んだカードをURLで共有（`9cards.so1ro.com` の共有URLは選んだカードがそのまま OGP 画像でプレビューされます）
- **画像で保存** — 3x3のカード画像をPNG保存

## 運用・デプロイ

- **GitHub Pages**: `master` ブランチのルートをそのまま配信
- **Cloudflare Workers**: `wrangler.jsonc`（`src/worker.js` + Static Assets + Images Binding）で `9cards.so1ro.com` に配信
- **テスト**: `npm test`

## クレジット

Created by そういちろう / [@black777cat](https://x.com/black777cat)

カード画像・データは [Scryfall API](https://scryfall.com/) を利用しています。
