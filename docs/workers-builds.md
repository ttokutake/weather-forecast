# Workers Builds の設定管理

天気予報は公開 Worker のため、Cloudflare Access は管理対象外です。設定ファイルは本番トリガーの分岐、パス、ルート、キャッシュ、ビルド・デプロイコマンドの8項目だけを管理します。Cloudflare のプレビュー、変数、シークレット、Worker のURLは変更しません。

## 初回だけ

1. GitHub Environments に `cloudflare-builds-read` と `cloudflare-builds-production` を作成し、どちらも `main` に限定します。
2. 読み取り側に `CLOUDFLARE_ACCOUNT_ID` と天気予報の `CLOUDFLARE_WORKER_TAG` を Variables として登録します。Cloudflare のユーザー所有の読取トークンを `CLOUDFLARE_BUILDS_READ_TOKEN` に登録します。Cloudflare 権限は対象アカウントの Workers Metadata Read-Only（または Workers Builds Configuration Read）です。
3. 対象アカウントだけに絞った別のユーザー所有トークン（Workers Builds Configuration Edit）を、書き込み側の `CLOUDFLARE_BUILDS_WRITE_TOKEN` に登録します。トークンの値は出力しないでください。
4. [読取API](https://developers.cloudflare.com/api/builds/triggers/methods/list/) で対象トリガーを一意に特定して8項目だけを取得し、確認した実値を `workers-builds.json` の `expected` に登録します。`null` は未登録で、照合は失敗します。まず読み取りで一致を確認し、初回は設定を書き換えないでください。
5. 初回導入後に実際のPRで `Workers Builds / production drift` が報告されるのを確認してから、必要に応じてそのチェックを必須にします。導入前に必須化するとステータスが作成されずマージできません。

## 以降

同じリポジトリからのPRでは、保護された `main` のコードで本番と現在の宣言を比較し、PRのJSONは実行せずデータとして検査します。書き込みは `workers-builds.json` が変わった保護 `main` の push のみです。前の宣言とも異なる値が見つかったら書き込まず、変更した項目だけを更新して再度照合します。実際のアプリ配信確認は従来の Workers Builds で行います。
