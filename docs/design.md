# 設計と運用

## コードとデータ

| ファイル                | 責務                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `src/app.ts`            | 画面、ハッシュによる地点切り替え、天気の要約。古いリクエストの結果は画面に反映しない |
| `src/locations.ts`      | 地点設定の復元と端末内の検索                                                         |
| `src/forecast-data.ts`  | Open-Meteo の応答を日別・時間別の表示値に変換                                        |
| `src/forecast-cache.ts` | 日本時間の日付計算と予報の再利用                                                     |

[Open-Meteo](https://open-meteo.com/en/docs) から明後日0時の降水量まで使うため、日本時間で3日分をまとめて取得します。今日と明日で同じ応答を再利用します。[天気コード](https://open-meteo.com/en/docs#hourly-parameter-definition)は晴れ・曇り・霧がその時点、雨・雪・雷雨が直前1時間を表します。0–6時には前者を0〜5時、後者を1〜6時から集計します。降水量も直前1時間の合計です。15–16時の棒には16時、23–24時には翌日0時の値が必要です。日最大UVは `uv_index_max` です。

## ブラウザーの保存形式

- `weather-forecast.v2` に自宅と職場の5桁の自治体コードを順に保存します。有効な設定がなければ旧版の自治体コード、旧版の地点番号の順に読み取り、新しいキーに自動保存します。旧データは変更しません。保存できなくても読み取った地点を表示します。
- 旧形式の行き先リンクも引き続き開けます。
- `weather-forecast.responses.v1` にリクエストURLと対象日で識別した予報を最大8件保存します。取得から10分未満で同じ日本時間の日付に限り再利用し、不正な応答は再取得します。
- 保存先は localStorage です。開発、プレビュー、本番はオリジンが異なるため、設定は共有されません。

## 地点データと出典

`src/data/municipalities.json` は自治体コード、都道府県、市区町村、よみ、緯度、経度、地点の補足を収録します。国土交通省の[市町村役場等及び公的集会施設データ](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P05-v3_0.html) 2022年版と[行政区域コード表](https://nlftp.mlit.go.jp/ksj/gml/codelist/AdminiBoundary_CD.xlsx) 2024年版を加工しています。[国土数値情報の利用規約](https://nlftp.mlit.go.jp/ksj/other/agreement.html) と [浜松市の区再編](https://www.city.hamamatsu.shizuoka.jp/ksh/faq/3.html) も参照してください。

原則は役所付近の代表点です。竹富町は西表島の上原付近を使い、管轄外の庁舎しかないなど代表点を特定できない自治体は省いています。

## CI と依存管理

- [Verify](../.github/workflows/verify.yml) は両ジョブで `.node-version` を読み、`pnpm install --frozen-lockfile` を実行します。
- `checks` は PR で依存の変更を検査し、重大度 high 以上の既知の脆弱性があれば失敗します。`pnpm lint`、`pnpm typecheck`、`pnpm check:files`、`pnpm test:coverage` を実行します。予報変換、キャッシュ、地点検索の文・分岐・関数・行に80%の基準を設定しています。
- `e2e` は `pnpm build` の後に Chromium を準備し、`pnpm test:e2e` で配信用ファイルを検証します。Cloudflare の配信設定は固定版の Wrangler のドライランでも検査します。トークンや配信は不要です。Playwright は Open-Meteo の応答を固定し、通信失敗も再現します。
- 両ジョブの成功を `verify` が確認します。[CodeQL](../.github/workflows/codeql.yml) は別に実行します。[main のルール定義](../.github/rulesets/codeql-main.json) は High 以上の脆弱性と Error を対象にしています。
- [Renovate](../renovate.json) の npm 通常更新と pnpm のインストールには公開から3日間の待機期間があります。Renovate の脆弱性修正は待機の対象外です。

## Cloudflare Workers Builds

`main` のビルドでは [Workers Builds のバージョン指定](https://developers.cloudflare.com/workers/ci-cd/builds/build-image/) に従い、Node.js は `.node-version`、pnpm は `package.json` の `packageManager` で指定します。変更時はビルドログで実際の版とコマンドを確認します。

- ビルドは `pnpm build` です。Cloudflare Workers Builds でも同じコマンドを使います。ビルドには開発依存が必要です。
- [Workers Builds の宣言](../infra/workers-builds/workers-builds.json) の `previews_enabled: false` で非本番ブランチのビルドを停止します。公開プレビュー URL とは別の設定です。
- [wrangler.jsonc](../wrangler.jsonc) は Static Assets として `dist/` のみを配信します。HTML、JS、自治体 JSON が対象です。`workers_dev: true` と `preview_urls: false` を維持します。直接配信の切替前は Workers Builds だけが本番に配信します。

公開範囲や用途を変更する際は [Open-Meteo 利用条件](https://open-meteo.com/en/terms) の非商用条件、利用上限、出典・加工の表示と [気象庁の予報業務FAQ](https://www.jma.go.jp/jma/kishou/minkan/q_a_m.html) を確認してください。予報取得時は地点の座標が提供元のログに残る可能性があります。

### GitHub の初期設定とトークン更新

GitHub Environments はどちらも `main` に限定し、対象の Cloudflare アカウントだけに権限を持つ別々のトークンを使います。

- `cloudflare-builds-read` に変数 `CLOUDFLARE_ACCOUNT_ID` とシークレット `CLOUDFLARE_BUILDS_READ_TOKEN`（Workers Metadata Read-Only）を設定します。
- `cloudflare-builds-production` にシークレット `CLOUDFLARE_BUILDS_WRITE_TOKEN`（Workers CI Write）を設定します。
- GitHub の `main` 保護では、[ルール定義](../.github/rulesets/codeql-main.json) の `verify` に加えて `Workers Builds / production drift` も必須チェックに指定します。発行元はどちらも GitHub Actions です。

### GitHub Actions 直接配信の試行

リポジトリ変数 `WEATHER_DIRECT_DEPLOY` が未設定なら現行の Workers Builds を使います。`enabled` にすると Builds の設定照合・反映を停止し、保護された main の初回 push 実行だけが直接配信の対象になります。変数の変更だけでは Cloudflare の自動配信は止まりません。

1. main の更新を止め、切替 PR の必須チェックと旧ビルドの完了を確認します。現行の Worker バージョン ID、Git 接続、ビルド設定、変数とトークンの復元元を控えます。復元できなければ切断しません。
2. main 限定の `cloudflare-builds-production` に変数 `CLOUDFLARE_ACCOUNT_ID` とシークレット `CLOUDFLARE_DEPLOY_TOKEN` を設定します。[アカウントトークン](https://developers.cloudflare.com/fundamentals/api/get-started/account-owned-tokens/) は `weather-forecast` だけを対象に Individual Workers の Editor を使います。
3. 対象 Worker の Settings → Builds → [Disconnect](https://developers.cloudflare.com/workers/ci-cd/builds/#disconnecting-builds) を確認してから変数を `enabled` にし、検査済みの切替 PR をマージします。既存の `Workers Builds / production drift` の必須指定だけを初回配信成功後、次の PR 前に解除します。`verify` と CodeQL は残します。
4. [Verify](../.github/workflows/verify.yml) の `publish` は同じ SHA の CodeQL 成功を待ち、ドライランと E2E 済みの成果物を直列で配信します。Worker のバージョンメッセージと main SHA、公開画面を確認します。失敗や応答不明時は配信履歴を確認し、再実行で再送しません。
5. 復旧時は main の更新を止め、配信中の処理が終了してから変数を解除します。必要なら [Deployments → Rollback](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/) で控えた版に戻します。Builds 再開には別途再接続・設定復元が必要です。再接続時の自動配信に注意し、設定照合と必須指定を復旧してから更新を再開します。
