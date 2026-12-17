# Workers Builds の設定管理

公開 Worker の本番ビルド設定だけを管理します。対象はブランチとパスの包含・除外、ルート、キャッシュ、ビルド・デプロイコマンドの8項目です。配信は引き続き Workers Builds と Wrangler が担当します。Access、プレビュー、環境変数、公開 URL は変更しません。

## 設定と権限

[本番の宣言](../workers-builds.json) は [初回の読み取り](https://github.com/ttokutake/weather-forecast/actions/runs/50077553942) で確認した値を基準にします。設定値をログに出力する初回専用の処理は削除しました。両方の GitHub Environments はブランチ `main` に限定し、対象アカウントだけに権限を持つ別々のユーザートークンを使います。

- `cloudflare-builds-read` に変数 `CLOUDFLARE_ACCOUNT_ID` とシークレット `CLOUDFLARE_BUILDS_READ_TOKEN` を設定します。権限は Workers Metadata Read-Only です。
- `cloudflare-builds-production` にシークレット `CLOUDFLARE_BUILDS_WRITE_TOKEN` を設定します。[更新 API](https://developers.cloudflare.com/api/builds/triggers/methods/edit/) の権限は Workers CI Write です。

read 側の変数 `CLOUDFLARE_WORKER_TAG` が未設定なら、[Worker 一覧](https://developers.cloudflare.com/api/workers/legacy/scripts/methods/list/) から id が `weather-forecast` の有効な1件の tag を解決します。[トリガー一覧](https://developers.cloudflare.com/api/builds/triggers/methods/list/) で external_script_id と trigger_name がともに tag に一致し、GitHub の ttokutake/weather-forecast に接続された有効な1件に限定します。対象が曖昧な場合は停止します。

## PR と必須チェック

同一リポジトリの PR は Verify 完了後に保護 main のコードで照合します。PR の JSON はデータとして読みます。本番と main に差分があれば失敗し、main と PR、本番と PR の差分は項目名だけを表示します。比較中に main が進んだら最新 main を取り込み再検証します。

登録 PR の head に `Workers Builds / production drift` の成功が付いたことと発行元を確認後、[既存ルール](../.github/rulesets/codeql-main.json) と GitHub 側で必須チェックに追加します。verify、最新 main への追従、CodeQL は維持します。fork PR にはこのステータスが付かないため、必須化後は信頼できる変更を同一リポジトリのブランチに取り込んで検証します。

## 変更の適用

初回の基準登録では GET で本番との完全一致を確認し、不一致なら停止します。登録後は宣言を変更した保護 main の push で、変更前の宣言と本番を照合し、更新が必要な場合だけ apply を実行します。main の先端と対象トリガーの UUID を再確認し、更新前後どちらとも異なる実値があれば停止します。変更項目だけ PATCH し、同じ UUID の8項目を再取得して検証します。手動・定期ジョブはありません。
