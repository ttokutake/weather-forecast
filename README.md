# 天気予報 / weather forecast
Windowsでは index.html を直接開いて予報画面を確認できます。依存パッケージやサーバーは不要です。

## 開発

- 動作確認：Windows でこのフォルダーの `index.html` を Edge で直接開きます。アプリを開くだけなら Node.js、依存パッケージ、ローカルサーバーは不要です。
-ソースの構文確認とWindows外部パッケージのインストールは不要です。
- GitHub Actions も同じ `node scripts/verify.mjs` を実行します。変更は PR で検証し、デプロイは別に管理します。
- 予報はブラウザーから取得します。サンプルはテストにのみ使い、通信エラー時は架空の予報を表示しません。

## 公開前に
- [Open-Meteo 利用条件](https://open-meteo.com/en/terms) に沿って、無料APIの非商用条件・利用上限・出典表示を確認する。データのライセンスとホストAPIの条件は別です。
- [気象庁の予報業務FAQ](https://www.jma.go.jp/jma/kishou/minkan/q_a_m.html) の範囲を確認する。6時間の天気要約を含む日本向け公開は、必要に応じて気象庁に確認し、適用を整理してから行う。
- 地点の出典と収録範囲は下記。公開は未実施です。

## 全国の地点検索
国土交通省の「国土数値情報（市町村役場等及び公的集会施設データ、2022年）」と「行政区域コード表（2024年）」を出典とし、天気予報用に代表点・検索用名称・自治体コードだけを抽出・加工しました。
- https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P05-v3_0.html
- https://nlftp.mlit.go.jp/ksj/gml/codelist/AdminiBoundary_CD.xlsx
- https://nlftp.mlit.go.jp/ksj/other/agreement.html
- 浜松市の区再編の出典: https://www.city.hamamatsu.shizuoka.jp/ksh/faq/3.html

原則は役所付近の代表点で、市区町村全域を代表する観測値ではありません。竹富町は石垣市の庁舎ではなく西表島・上原付近を使用します。管轄外の庁舎しかない地点など、代表点を安全に特定できない行は掲載していません。都道府県名・自治体名・かなでの検索は端末内で行います。
file URL のブラウザ保存は環境に依存します。旧版と同じ index.html を開いた場合は旧3地点の登録を読み込み、市区町村コードで引き継ぎます。公開版は固定のHTTPSオリジンを使用します。

## CodeQL と main のマージ条件
Podcast Player、バスケニュースと同じ方針です。CodeQL は、main 向けの PR と main の更新時に JavaScript/TypeScript と GitHub Actions を解析します。

- 解析ジョブの成功は「解析と結果の送信が完了した」という意味です。検出結果が問題ないという意味ではありません。
- main で必要な CodeQL 結果がまだない場合、または **High 以上の脆弱性**か **Error** が検出された場合は、マージを止めます。既存のテストの必須チェックは、この保護とは別に維持します。
- ワークフローは [.github/workflows/codeql.yml](.github/workflows/codeql.yml)、ルール定義は [.github/rulesets/codeql-main.json](.github/rulesets/codeql-main.json) です。
- GitHub リポジトリ作成後に **Settings → Rules → Rulesets** で同じ設定を適用します。対象は main、Enforcement は Active、バイパスなし。**Require code scanning results → CodeQL** の Security alerts を **High or higher**、Alerts を **Errors** に設定します。
- Windows のローカル版では、定義を置いただけで保護が有効になるわけではありません。GitHub 上で main にルールが適用され、PR の解析結果が返るところまで確認します。
