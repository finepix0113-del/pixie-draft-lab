# PIXIE DRAFT LAB

League of Legends のドラフト、ビルド確認、戦績管理、振り返りをスマートフォンから使える個人用Webアプリです。Vanilla JavaScript の静的サイトで、アカウント登録や有料サービスは不要です。

## 使い方

1. 初回は「設定」で Riot ID・ランク・熟練度を登録します。TOP と SUP には初期プールがあります。JG・MID・ADC は「追加」から登録できます。
2. 「ドラフト」で自分のロールと、分かっている敵味方を選びます。推奨ピックの配点は設定で変更できます。スコアは独自指標で、欠けている項目を除いた配点で正規化します。配点の少ない結果は根拠が限られます。
3. 候補の「ビルド」「対面攻略」で攻略案を見ます。未収録の対面は未検証と表示します。
4. 「戦績」で試合を手動登録し、「ノート」で次回の改善点を残します。設定のOP.GGリンクは登録した Riot ID で開きます。
5. Android は Chrome のメニュー、iPhone は Safari の共有メニューからホーム画面に追加できます。アプリ内の「設定 → ホーム画面に追加」でも案内します。

### データの保管と移行

保存は端末のブラウザ内です。「設定 → バックアップを保存」で JSON を保存し、新しい端末で復元できます。ブラウザのサイトデータ削除や別のURLへの移動の前に保存してください。端末間の自動同期はありません。

戦績のCSV列は `id,date,champion,opponent,role,result,kills,deaths,assists,rank,lp` です。日付は `YYYY-MM-DD`、チャンピオンは Data Dragon のID（例 `Ornn`）、ロールは `TOP/JG/MID/ADC/SUP`、勝敗は `win/loss` を使います。IDの一致で更新し、空のIDには新しいIDを作ります。集計済みの過去戦績は保存されていません。集計値から試合明細を推測せず、元の明細がある場合に取り込んでください。

## 開発・テスト

- `npm run dev` で起動し、同じPCのブラウザで `http://localhost:3000/` を開きます。HTMLファイルを直接開くとES Modulesや取得処理が動作しません。
- Node.js 22以降で `npm test` を実行します。検索、配点、構成、CSV、保存データ移行、攻略IDの整合性を検証します。
- ブラウザ検証は Playwright を開発環境で使います。 `npm install --no-save --no-package-lock playwright` と `npx playwright install chromium` の後に `node scripts/check-browser.cjs` を実行します。既存の Chromium を使う場合は `CHROMIUM_BIN` にパスを指定します。テストは GitHub Pages と同じサブディレクトリを使用します。
- GitHub への変更は開発ブランチから PR を開き、依頼者の確認後に main に反映します。

## GitHub Pages の公開

承認後にPRをマージし、GitHub の **Settings → Pages → Build and deployment** で **Deploy from a branch** を選びます。ブランチを **main**、フォルダーを **/ (root)** にして保存します。公開結果は同画面で確認できます。公開サイトにはアプリと攻略データが含まれます。登録した戦績やノートはブラウザに保存されます。
公開予定URLは [GitHub Pages](https://finepix0113-del.github.io/pixie-draft-lab/) です。

公開前に Riot Developer Portal で開発者ポリシーと製品登録手順を確認してください。画像・データには公式 Data Dragon を用い、画面に非公式アプリの免責を表示しています。 [Riot 開発者ポリシー](https://developer.riotgames.com/policies/general) · [LoL ポリシーと Data Dragon](https://developer.riotgames.com/docs/lol) · [Riot ファンコンテンツ条件](https://www.riotgames.com/en/legal)

## データの更新

1. `python3 scripts/update-data.py` を実行します。最新バージョンを一度決定し、同パッチの日本語データと英語チャンピオン名をまとめて取得します。アプリの設定画面で公式データのパッチと取得時刻を確認できます。
2. `data/strategy.json` の攻略を公式スキル記述やパッチノートと照合します。確認できた攻略パッチ、更新日、根拠と信頼度を更新します。公式データと攻略パッチが異なる場合、アプリはその差を表示します。
3. キャッシュが切り替わるよう `sw.js` のシェルキャッシュ名を更新し、テストします。更新を受信した後、アプリを開いているタブをすべて閉じて再度開くと新しいシェルに切り替わります。

## 主なファイル

| ファイル | 内容 |
| --- | --- |
| `index.html`, `css/app.css` | レスポンシブ画面とUIスタイル |
| `js/app.js`, `js/ui.js` | 画面、チャンピオン選択、公式画像 |
| `js/engine.js` | 検索、構成の定性的分析、推奨ピック計算 |
| `js/personal.js`, `js/storage.js` | 戦績・ノート・設定のUI、保存・移行・CSV |
| `data/riot.json`, `data/strategy.json` | 公式スナップショット、独自攻略データ |
| `manifest.json`, `sw.js` | PWAとオフライン用キャッシュ |

## 収録範囲と今後の拡張

- 公式チャンピオンの検索と5ロールのプール・ドラフト入力に対応しています。構成の特性は一部チャンピオンのみです。収録数を構成分析に表示します。
- 初期攻略はオーン、イラオイ、モルデカイザーとSUPを優先しています。SUPのベースビルドには役割別の共通案を含みます。対面の評価とビルドは編集案で、対面勝率や最適ビルドの統計は掲載していません。
- 初回起動は配信先への接続が必要です。初回オンライン起動後は画面・公式スナップショットと端末内の機能をオフラインで使えます。キャッシュにない公式アイコンやスキルは代替表示になります。
- Riot APIによるライブ戦績の同期、資料を追加した対面・特性の拡充、iOS/Androidの実機検証は今後の対象です。
