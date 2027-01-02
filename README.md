# 天気予報

自宅、職場、行き先の今日・明日の天気と、1時間ごとの降水量をスマホで確認できます。

## ローカル起動

Node.js は [.node-version](.node-version) で、pnpm は [package.json](package.json) の `packageManager` で指定したバージョンを使います。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

[http://127.0.0.1:8787/](http://127.0.0.1:8787/) を開きます。ブラウザーが Open-Meteo に自治体の代表点を送って予報を取得します。API キーや Cloudflare アカウントは不要です。

- [仕様](docs/spec.md) に地点の切り替え、降水量の読み方、通信エラー時の動作をまとめています。
- [設計と運用](docs/design.md) に保存形式、地点の出典、CI と Cloudflare の配信手順をまとめています。

## 変更の確認

| コマンド             | 確認内容                                               |
| -------------------- | ------------------------------------------------------ |
| `pnpm check`         | Biome、型検査、未使用ファイルの検査 `pnpm check:files` |
| `pnpm test`          | Vitest の単体テスト                                    |
| `pnpm test:coverage` | テストとカバレッジ判定                                 |
| `pnpm build`         | Vite で配信用の `dist/` を生成                         |
| `pnpm preview`       | ビルド結果を [ローカルで確認](http://127.0.0.1:4173/)  |

`pnpm check:files` は Git の追跡対象を調べます。新しいファイルは `git add` してから確認してください。

E2E はプレビューを停止してから実行します。初回は Chromium のインストールが必要です。

```sh
pnpm exec playwright install chromium
pnpm build
pnpm test:e2e
```

Windows でインストール済みの Edge を使う場合は、Chromium のインストールを省き、PowerShell で `$env:WEATHER_BROWSER_CHANNEL = "msedge"` を指定できます。ポート 4173 が使用中なら `WEATHER_TEST_PORT` で変更できます。
