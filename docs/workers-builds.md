# Workers Builds の設定管理

公開 Worker の本番ビルド設定だけを管理します。対象はブランチとパスの包含・除外、ルート、キャッシュ、ビルド・デプロイコマンドの8項目です。配信は引き続き Workers Builds と Wrangler が担当します。Access、プレビュー、環境変数、公開 URL は変更しません。

## 初回の移行

1. GitHub Environments の `cloudflare-builds-read` と `cloudflare-builds-production` をどちらもブランチ `main` だけに制限します。read 側に変数 `CLOUDFLARE_ACCOUNT_ID` とシークレット `CLOUDFLARE_BUILDS_READ_TOKEN` を登録してから導入 PR をマージします。対象アカウント限定のユーザートークンに Workers Metadata Read-Only を付与します。
2. 保護された main に [宣言](../workers-builds.json) が初めて追加され、`expected` が `null` の場合だけ、既存の push の plan が GET で実値を採取します。[Worker 一覧](https://developers.cloudflare.com/api/workers/legacy/scripts/methods/list/) で id が `weather-forecast` の1件から tag を取得し、[トリガー一覧](https://developers.cloudflare.com/api/builds/triggers/methods/list/) を確認します。Podcast Player と同じく external_script_id と trigger_name がともに tag に一致し、GitHub の ttokutake/weather-forecast に接続された有効な1件に限定します。
3. plan のログに出た `expected` だけを宣言へ転記します。公開ログには main 用の既知の安全な形式だけを許可します。候補が曖昧、ページが不完全、許可外のコマンドなどの場合は値を出さずに停止します。実値は非公開の管理画面で確認し、推測や API 応答全体の転載は避けます。
4. 登録 PR は本番の8項目と完全一致する場合だけ照合に成功します。登録時の push も GET のみで、不一致なら停止します。初回採取用の分岐は登録後に削除できます。以後は任意で read 側の変数 `CLOUDFLARE_WORKER_TAG` に確認済みの tag を固定できます。未設定なら読み取り時に名前から解決します。
5. 設定変更を始める前に、production 側に別の対象アカウント限定ユーザートークンを `CLOUDFLARE_BUILDS_WRITE_TOKEN` として登録します。[更新 API](https://developers.cloudflare.com/api/builds/triggers/methods/edit/) の権限は Workers CI Write です。

## PR と必須チェック

同一リポジトリの PR は Verify 完了後に保護 main のコードで照合します。PR の JSON はデータとして読みます。本番と main に差分があれば失敗し、main と PR、本番と PR の差分は項目名だけを表示します。比較中に main が進んだら最新 main を取り込み再検証します。

導入 PR 自身では新しい workflow_run がまだ動きません。登録 PR の head に `Workers Builds / production drift` の成功が付いたことと発行元を確認後、[既存ルール](../.github/rulesets/codeql-main.json) と GitHub 側で必須チェックに追加します。verify、最新 main への追従、CodeQL は維持します。fork PR にはこのステータスが付かないため、必須化後は信頼できる変更を同一リポジトリのブランチに取り込んで検証します。

## 変更の適用

宣言を変更した保護 main の push で、変更前の宣言と本番を照合し、更新が必要な場合だけ apply を実行します。main の先端と対象トリガーの UUID を再確認し、更新前後どちらとも異なる実値があれば停止します。変更項目だけ PATCH し、同じ UUID の8項目を再取得して検証します。手動・定期ジョブはありません。
