# 天気予報 / weather forecast

Windowsでは、このPC内だけに接続できるローカルプレビューで予報画面を確認できます。依存パッケージのインストールは不要です。

## 開発

- Node.js 24 で `node scripts/preview.mjs` を実行して、[http://127.0.0.1:8787/](http://127.0.0.1:8787/) を開きます。ポートは固定、接続はこのPC内に限定します。依存パッケージは不要です。ソースを編集したら再起動して配信ファイルを更新します。
- 地点データは `src/data/municipalities.json` が唯一の原本です。ブラウザーのファイル読み込み制限のため、HTMLを直接開く方法からローカルHTTPへ切り替わりました。以前のファイルURLで保存した地点は削除されませんが、ローカルHTTPには自動で引き継がれません。新しいURLで一度だけ設定してください。
- 予報はブラウザーから Open-Meteo に取得します。通信エラー時は架空の予報を表示せず、再試行できます。

## 静的検査とテスト

Node.js 24 と package.json の packageManager で指定した pnpm を使用します。予報画面を見るだけなら上記の手順で動きます。

1. `pnpm install --frozen-lockfile` で開発依存を入れます。
2. `pnpm lint` は Biome による構文・ルール・書式の検査です。
3. `pnpm test` は Vitest で予報の変換・キャッシュ・地点検索・配信ファイルを検査します。カバレッジ付きは `pnpm test:coverage` です。
4. 初回は `pnpm exec playwright install chromium` を実行します。`pnpm test:e2e` は、別ポートの `127.0.0.1:4173` を起動し、実ブラウザーを使ってスマホ操作を確認します。Open-Meteo の応答は模擬するため、シークレットは不要です。ポート競合時は `WEATHER_TEST_PORT` で変更できます。

GitHub Actions の `checks` と `e2e` が両方成功すると必須の `verify` が通ります。CodeQL は別に実行します。PR では GitHub Dependency Review で新たに入る依存パッケージを検査し、重大度 high 以上の既知の脆弱性があれば失敗します。

## 依存パッケージの更新

- Podcast Player・バスケニュースと同じく、Renovate は npm パッケージの更新PRだけを作成します。通常更新は公開から3日以上経過し、公開日時を確認できるバージョンが対象です。脆弱性の修正は待機期間の対象外です。
- CI とブランチ保護を通過した Renovate のPRは GitHub の自動マージ対象です。通常の pnpm インストールも3日間の待機ルールを適用します。

## 配信用ファイル

- `node scripts/build.mjs` はブラウザーに必要なファイルだけを `dist/` にコピーします。テスト、Git設定、リポジトリの他のファイルは含みません。
- Cloudflare Workersの[Static Assets](https://developers.cloudflare.com/workers/static-assets/)を使用する構成です。`wrangler.jsonc` は `dist/` だけを指定し、Workerの実行コードやDBは不要です。
- 本番の workers.dev URL は workers_dev: true で維持し、バージョンごとの直接URLは preview_urls: false で無効にします。
- 公開条件を確認してから Workers Builds で保護された `main` に接続する予定です。ビルドコマンドは `node scripts/build.mjs`。この変更だけではCloudflareの作成、配信、プレビュー公開は行いません。

## 公開前に

- [Open-Meteo 利用条件](https://open-meteo.com/en/terms) に沿って、無料APIの非商用条件・利用上限・出典表示を確認する。データの CC BY 4.0 ライセンス（出典・加工の明示）とホストAPIの条件は別です。予報取得時に代表地点の緯度・経度を送信し、提供元の障害調査用ログに座標が残る場合があります。
- [気象庁の予報業務FAQ](https://www.jma.go.jp/jma/kishou/minkan/q_a_m.html) の範囲を確認する。6時間の天気要約を含む日本向け公開は、必要に応じて気象庁に確認し、適用を整理してから行う。
- 地点の出典と収録範囲は下記。公開は未実施です。

## 全国の地点検索

国土交通省の「国土数値情報（市町村役場等及び公的集会施設データ、2022年）」と「行政区域コード表（2024年）」を出典とし、天気予報用に代表点・検索用名称・自治体コードだけを抽出・加工しました。

- https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P05-v3_0.html
- https://nlftp.mlit.go.jp/ksj/gml/codelist/AdminiBoundary_CD.xlsx
- https://nlftp.mlit.go.jp/ksj/other/agreement.html
- 浜松市の区再編の出典: https://www.city.hamamatsu.shizuoka.jp/ksh/faq/3.html

原則は役所付近の代表点で、市区町村全域を代表する観測値ではありません。竹富町は石垣市の庁舎ではなく西表島・上原付近を使用します。管轄外の庁舎しかない地点など、代表点を安全に特定できない行は掲載していません。都道府県名・自治体名・かなでの検索は端末内で行います。

## CodeQL と main のマージ条件

Podcast Player、バスケニュースと同じ方針です。CodeQL は、main 向けの PR と main の更新時に JavaScript/TypeScript と GitHub Actions を解析します。

- 解析ジョブの成功は「解析と結果の送信が完了した」という意味です。検出結果が問題ないという意味ではありません。
- main で必要な CodeQL 結果がまだない場合、または **High 以上の脆弱性**か **Error** が検出された場合は、マージを止めます。既存のテストの必須チェックは、この保護とは別に維持します。
- ワークフローは [.github/workflows/codeql.yml](.github/workflows/codeql.yml)、ルール定義は [.github/rulesets/codeql-main.json](.github/rulesets/codeql-main.json) です。
- GitHub リポジトリ作成後に **Settings → Rules → Rulesets** で同じ設定を適用します。対象は main、Enforcement は Active、バイパスなし。**Require code scanning results → CodeQL** の Security alerts を **High or higher**、Alerts を **Errors** に設定します。
- Windows のローカル版では、定義を置いただけで保護が有効になるわけではありません。GitHub 上で main にルールが適用され、PR の解析結果が返るところまで確認します。
