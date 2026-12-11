# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [0.3.0-beta.6] - 2026-12-12

### Added
- **MySQL 接続オプションの拡張（`allowPublicKeyRetrieval` / `ssl`）**:
  - `database.mysql` に `allowPublicKeyRetrieval`（デフォルト `true`）および `ssl`（`boolean | object`）設定を追加し、`mysql2` 3.26+ における MySQL 8.4 非 TLS 接続互換性と TLS 接続設定を両立。

### Changed
- **ランタイム・ミドルウェア・フレームワークの近代化**:
  - 推奨ランタイムを **Node.js 26** へ移行（Node.js 24 および 22.12+ は後方互換として継続サポート、`engines.node` を `>=22.12.0` へ更新）。
  - Docker ベースイメージを **Debian 13 (Trixie)**（`node:26-trixie-slim`）へ、DB 検証環境を **MariaDB 11.8 LTS / MySQL 8.4 LTS** へ刷新。
  - **Hono v5 (`5.0.1`)** へメジャーアップグレード。
- **ドロップログの肥大化防止と書き込み直列化**:
  - 大規模スクランブル発生時等にドロップログが数百 MB へ肥大化するのを防ぐため、個別イベント行の出力上限を 10,000 行に設定（末尾の PID 別集計サマリーおよび DB 集計値は全パケット分を正確に記録）。
  - `DropCheckerModel` のログ追記を直列化し、詳細行とサマリー行の順序を保証。
- **依存関係・セキュリティの更新**:
  - `svelte` (5.60.2), `vite` (8.4.2), `mysql2` (3.26.6), `aribb24.js` (2.0.37), `hls.js` (1.7.5), `@lucide/svelte` (1.89.0), `eslint` (10.16.0), `vitest` (5.1.2), `@playwright/test` (1.66.0) 等を最新安定版へ追従し、推移的依存（`dompurify`, `engine.io`, `fast-xml-parser`, `glob`, `cross-spawn` 等）の脆弱性を解消。

### Fixed
- **`arib-probe` の TS パケット誤同期・異常タイムコード・番組境界偽ドロップの解消**:
  - `TsProbe` および `TsSubtitleId3Muxer` に連続 3 パケット `0x47` 確認による多段同期ロック（＋未同期バッファ 376 バイト上限）を導入し、録画開始直後の未アライン断片による偽 PID の `error: 1` / `scrambling: 1` 誤検知を根治。
  - `transportErrorIndicator` チェックを PCR 追跡より先に評価するよう修正し、破損パケットによる異常タイムコード発生を防止。
  - PMT 更新時にストリーム構成から外れた PID（NHK Eテレ解説放送の副音声 `0x0111` 等）の `continuity_counter` 状態をリセットし、番組切替時の偽ドロップを防止。
- **時間指定予約の終了時刻延長タイマー修正**:
  - `RecordingStreamCreator.changeEndAt()` で新しい終了タイマーを設定する前に旧タイマーを `clearTimeout` するよう修正。
- **読み取り専用モードのアクセスログ改善**:
  - 読み取り専用モード時の不要な 403 リクエストを抑止し、403 アクセスログを `info` レベルへ整理。

### Documentation
- 録画マニュアル（`docs/manual/recording.md`）に録画開始・終了タイミングの仕様（`getProgramStream` vs `getServiceStream`）およびドロップログ詳細行上限を追記。
- FFmpeg 9 ビルドガイドおよび設定マニュアル（`docs/manual/configuration.md`）、`README.md` の動作環境・ミドルウェア記述を同期。

## [0.3.0-beta.5] - 2026-10-31

### Added
- **ヘッダー統合検索とポップオーバーナビゲーション**:
  - ヘッダーに番組・録画・ルールの横断検索が可能な統合検索バーを追加。
  - 検索候補のポップオーバー表示とキーボード操作によるスムーズな画面遷移に対応。
- **録画詳細画面のナビゲーション強化とルール編集導線**:
  - 録画詳細画面上部に呼び出し元画面（録画一覧・ダッシュボード・ルール等）への確実な「戻る」ボタンと、該当録画に紐づくルールがある場合の「ルール編集」ボタンを追加。
- **録画中・エンコード中のファビコン動的ステータス表示**:
  - ブラウザタブのファビコンに録画中（赤丸）およびエンコード中（青丸）のバッジをリアルタイム重畳描画し、他タブ作業時でもステータスを一目で把握できるように改善。

### Changed
- **動画再生中のマウスカーソル自動非表示と進捗表示の改善**:
  - 全画面およびウィンドウ再生時、操作停止後にマウスカーソルとコントロールバーを自動的に非表示化。
  - 予約・録画一覧の進捗率表示において、小数点以下を第1位切り捨てで統一し表示揺れを解消。
- **ログレベルの最適化とライフサイクル可観測性向上**:
  - 予約一括更新ログの集約、定期スケジューラーの不要な info ログを debug へ格下げし運用ログのノイズを低減。
  - ストリーミングおよび動画生成プロセスのライフサイクルログを強化し、異常検知とトラブルシューティングの容易性を向上。
- **依存関係の更新**:
  - `svelte` (5.57.3), `hls.js` (1.7.4), `@lucide/svelte` (1.66.0), `eslint` (10.14.0), `@typescript-eslint/*` (8.72.1), `@hono/swagger-ui` (0.6.2) 等の最新安定版へ追従。また脆弱性対応として `dompurify` および `body-parser` を更新。

## [0.3.0-beta.4] - 2026-10-18

### Added
- **ダッシュボードの予約カード視認性向上とステータス表示の統一**:
  - ダッシュボードの直近予約カードにおいて、ステータス（`● 録画中`、`チューナー競合`、`スキップ中`、`重複スキップ`）に応じたバッジ（`Badge`）を表示。
  - 予約一覧画面（`/reserves`）と背景色・枠線色のカラー体系を完全共通化（`getReserveStatusColorClass`）し、左の録画一覧とカード体裁（`rounded-xl border p-3.5`）を揃えつつ、ステータスが即座に識別できるように改善。
- **シークバーのタイムバブル表示とプレビュー操作性向上**:
  - 動画プレイヤーのシークバー操作（マウスホバー・タッチ・ドラッグ）時に、シーク先時刻をプレビュー表示するタイムバブル機能を追加（等幅数字フォント `tabular-nums`、操作時透過率制御、モバイル操作時の指隠れ防止座標オフセット対応）。
- **ルール編集画面からの呼び出し元画面復帰**:
  - 番組表・予約一覧・ルール一覧・放送中・ダッシュボードからルール編集画面（`/rule/edit`）へ遷移した際、保存・キャンセル・戻る操作時に元の画面のスクロール位置やタブ状態・対象アイテムへ復帰する導線をサポート。

### Changed
- **Node.js 組み込みモジュール・Pure DI アクセサの近代化**:
  - `node:` プレフィックスの統一（`node:fs`, `node:path`, `node:events` 等）および `import.meta.dirname` の採用。
  - 不要コードや重複ロジックの排除によりコードベースの保守性と堅牢性を向上。
- **依存関係の更新**:
  - `aribb24.js` を 2.0.34 に更新、その他のマイナー・パッチ依存関係を追従。

### Fixed
- **モバイル環境における動画シーク時の全画面解除防止**:
  - スマホ環境（iOS Safari / Android Chrome）でのシーク操作時に、メディア要素の過剰な破棄（`removeAttribute('src')`）を抑止することで、アンマウントや全画面（Fullscreen）解除が発生する不具合を解消しシーク動作を安定化。
- **動画再生時の再開（Resume）トースト重複表示の抑制**:
  - プレイヤー初期化時の二重発火やシーク・内部リロード時の不要なトースト通知の連続表示を抑制。

## [0.3.0-beta.3] - 2026-10-16

### Added
- **録画詳細画面（`/recorded/detail`）へのインライン動画プレイヤー統合**:
  - 別画面遷移（`/recorded/watch`）を廃止し、録画詳細画面上部のサムネイル領域にインライン動画プレイヤーを統合（旧 URL は詳細画面へ自動リダイレクト）。
  - スクロール時の上部吸着（スティッキー固定、デフォルト無効）とプレイヤー右上ピン留めボタンによる切り替え・`localStorage` 永続化に対応（横向き狭小画面では自動解除、全画面表示時はピン非表示）。
  - 生成ファイル一覧からのリアルタイム再生切り替え、Kodi 送信時のインライン再生自動停止、および詳細画面の各種操作メニュー（「…」サブメニュー）の集約。
- **動画プレイヤーのダブルタップ・連打による累積シーク操作**:
  - 画面左右のダブルタップおよび中央クイック操作ボタンの連打による累積シーク表示（-10s / +30s の加算と 280ms デバウンス実行）に対応。
- **エンコードコマンドにおける `%FFMPEG%` マクロ展開と `PATH` 解決サポート**:
  - エンコードプリセット（`encode`）の `cmd` において `%FFMPEG%` マクロの自動展開および実行バイナリの `PATH` 環境変数解決に対応。

### Fixed
- **設定ファイル（`config.yml`）のストリーム設定ディープマージと正規化**:
  - `stream.recorded` / `stream.live` 配下の各ストリーム方式（`ts`, `encoded`）をディープマージし、一部設定のみを記述した際にデフォルトプリセットが保持されるよう改善。また、`encode.stallTimeoutSeconds` 設定の引き継ぎ漏れを修正。
- **放送局情報が DB 上に存在しない場合のエンコード・外部コマンド実行の安全性向上**:
  - 対象の放送局（`channel`）が DB から削除されている場合でも例外をスローせず、チャンネル名マクロ（`%CHNAME%` / `HALF_WIDTH_CHNAME`）を安全に空文字列へフォールバックするよう修正。

### Documentation
- **ドキュメント全体の現行状態統一・スリム化と事実確認**:
  - 全マニュアル（`docs/manual/`）および開発仕様書（`docs/dev/`）を現行仕様（Current State Only）に統一・圧縮し、コード実装との乖離や廃止済み設定の残骸を一掃。

## [0.3.0-beta.2] - 2026-10-12

### Added
- **重複予約元の録画確認モーダル新設と重複手動解除 UX の改善**:
  - 重複（overlap）予約の解除操作時に、重複元の予約が既に録画済みかどうかを視覚的に明示・確認するモーダルを新設。
  - 操作ミスによる意図しない多重録画の防止と、直感的な確認フィードバックを提供。
- **エンコード補助パッケージ `@epgdeck/enc-helper` の新設と HW HEVC 対応**:
  - エンコード処理共通ロジックを Monorepo 内部パッケージ `packages/enc-helper`（`@epgdeck/enc-helper`）として分離・共通化。
  - Intel VAAPI HEVC におけるインターレース解除（deinterlace）および Q-Slope チューニング付きのアダプティブビットレート自動プローブ機能を新規実装。
- **エンコード設定の柔軟性向上**:
  - アスペクト比を維持したダウンスケール正規化、`tune` オプション指定のサポート、およびソースファイル選択の柔軟化を追加。

### Changed
- **エンコード進捗監視の刷新（処理倍速依存から完全ストール検知へ）**:
  - 従来の処理倍速（rate）低下によるタイムアウト誤検知を廃止し、動画再生位置（`time=`）やパーセントの進捗が一定時間（デフォルト10分）完全に停止した場合のみをフリーズ・無限ループとして検知・安全に回収するストールウォッチドッグ（`progressStallTimeout`）を導入。超長時間・高負荷エンコードの完走を確実に保証。
- **実行権管理 (`ExecutionManagementModel`) の二重解放防止ガードと予約制御の例外安全 (`try...finally`) 統一**:
  - `ExecutionManagementModel` のディスパッチロジックを分離し、保持中の `lockId` 以外のアンロック要求を早期 return して無視することで、重複解放や古い ID による誤ディスパッチを構造的に遮断。
  - `ReservationManageModel`（全10メソッド）および `StreamManageModel` の手動アンロックを `try...finally` に統一し、同期待ち・DB例外発生時の完全な実行権解放を保証。
  - ロック解放完了直後にイベント（`emitUpdated` / `notifyClient`）を発行する非ブロッキングライフサイクルを厳格に保持。

### Fixed
- **MP4 muxer における 32-bit 字幕 duration オーバーフロー防止**:
  - ARIB STD-B24 字幕を MP4 コンテナへ格納する際、ミリ秒タイムベースを用いて 32-bit 整数オーバーフローによる字幕欠落・コンテナ破損を防止。
- **録画待機時間の計算精度向上と放送遅延考慮**:
  - 時刻指定予約における待機時間（`waitTime`）計算のロバスト性を向上し、放送波・チューナーの遅延を適切にハンドリング。
- **録画ファイル移動ツール (`moveRecordedFiles`) の属性保持**:
  - 異なるストレージデバイス間でのファイル移動時に、タイムスタンプ（更新日時・作成日時）およびファイルパーミッション属性を完全に保持するよう改善。

## [0.3.0-beta.1] - 2026-10-05

### Changed
- **Pure DI への全面刷新（Inversify / reflect-metadata の完全排除）**:
  - `inversify` および `reflect-metadata` への依存を完全撤廃し、TC39 Stage 1 レガシーデコレータ設定（`experimentalDecorators`, `emitDecoratorMetadata`）を削除。
  - TypeScript 標準の型安全な `ModelContainer`（DI コンテナ）および Composition Root（`ModelContainerSetter`）を自前実装。シングルトン・トランジェント・遅延初期化プロバイダ・循環依存検知をサポートし、起動速度と型安全性を向上。全モデル・DB・イベント・サービスから `@injectable()` / `@inject()` デコレータを排除。
- **デッドコード・旧レガシー定義のクリーンアップ**:
  - EPGStation v1/v2 由来の旧定数ファイル（`client/src/lib/event.ts`）、未使用 TypeORM Entity（`src/db/entities/Rule.ts`）、空ディレクトリおよび内部の未使用エクスポート（`getDrizzleInstance`, `responseJSON`, `createThumbnailBodySchema`, `formatBitrate`）を完全整理。

### Fixed
- **アクセスログにおける正確な HTTP ステータスコード記録**:
  - Hono アクセスログミドルウェアにおいて、未送信の Node `ServerResponse` デフォルトステータス（200）で上書きされていた問題を修正し、4xx/5xx エラーレスポンス時も正確なステータスコードを記録可能に。また、未処理例外発生時も確実にログ出力されるよう `try...finally` で保護。
- **短時間番組（スポット枠等）におけるサービスストリーム利用による EIT タイムアウト回避**:
  - 放送波の EIT 更新間隔（最大約 20 秒）を下回る極めて短時間の番組（1分枠・天気予報・スポットニュース等）において、Mirakurun `getProgramStream` の EIT 待機によるタイムアウト・録画失敗を防止するため、設定可能な閾値（デフォルト 60 秒以下）に基づいてサービスストリーム（`getServiceStream`）へ自動切り替え。
- **エンコードおよびサムネイルログにおける不要な undefined 出力の抑止**:
  - エンコード・サムネイル生成ログにおいて、空のパラメータが `undefined` として出力されていた表示ノイズを解消。
- **リードオンリーモード（閲覧専用）時の UI 導線の最適化**:
  - 閲覧専用モード有効時に、操作不能な導線（番組表モーダルの「ルール追加」、ルール一覧の「ルール追加」およびカードクリック遷移、ダッシュボードの「ルール編集」ボタン）を非表示化。個別予約モーダルで編集フォームの代わりに閲覧用カードを表示。
- **動画プレイヤーシークバーのホバー時垂直位置ズレ解消**:
  - シークバーにホバーした際、高さ変化アニメーション（`hover:h-2.5`）によって垂直位置がガタついていた挙動を解消。

### Documentation
- **ドキュメント全体の実装同期**:
  - `packages/arib-probe`、放送追従（EIT・イベントリレー・短時間番組ストリーム切り替え）、オンデマンド WebVTT 字幕抽出、ドロップログ可視化、リードオンリーモード等の最新実装に合わせて `README.md`、`docs/manual/`、`docs/dev/` を同期。

## [0.2.0-beta.1] - 2026-10-04

### Added
- **自前 TS 解析・ドロップ監視パッケージ `arib-probe` の新設**: 外部の長期間未保守パッケージ `aribts`（2018年停止）およびその推移的依存（C++ バインディング残骸、古いイベントエミッタ等 9 パッケージ）を完全排除し、ゼロ依存・Pure TypeScript・ESM ネイティブの内部パッケージ `packages/arib-probe` を新設。
  - 188 バイト TS パケット同期・ヘッダ解析（エラーフラグ、連続性カウンタ、スクランブル）
  - 高速 CRC32/MPEG-2 テーブル計算
  - PMT（Program Map Table）および TOT/TDT（放送時刻）の軽量デコード
  - PCR（Program Clock Reference）デコードによるメディア経過時間（タイムコード `HH:MM:SS.mmm`）の追跡とドロップログへの付与
  - 規格準拠の PID / StreamType 名称解決ヘルパー（`resolvePidName` 等）と `getResult()` へのストリーム名自動結合
  - `DropCheckerModel` のパイプラインを `TsProbe` 単一ストリームへ集約し、重複していた約 120 行の switch 文を撤廃。型安全性と保守性を劇的に向上。
- **字幕 PES 解析 & HLS ID3 Timed Metadata 生成の内製化 (`arib-subtitle-timedmetadater` の完全排除)**:
  - 外部パッケージ `arib-subtitle-timedmetadater` および間接依存（`arib-mpeg2ts-parser`, `commander` 計 3 パッケージ）を完全アンインストール。
  - `packages/arib-probe` に以下をゼロ依存・Pure TypeScript で新規実装：
    - `TsPesParser`: TS パケット跨ぎの可変長 PES 組み立ておよび 33bit 90kHz PTS デコーダー
    - `TsPacketizer`: セクションおよび PES データの 188 バイト TS パケット化（Adaptation Field スタッフィング対応）
    - `ID3`: ID3v2 PRIV (`aribb24.js`) フレーム生成および PMT ディスクリプタ（`metadata_pointer_descriptor` / `metadata_elementary_stream` 0x15）生成
    - `TsSubtitleId3Muxer`: PMT 自動書き換えおよび ID3 Timed Metadata 再多重化 Transform ストリーム
  - 上流ライブラリに存在していた `data_group_id != 1` 破棄バグ（FIXME）を解消し、CaptionManagement (Group 0) と CaptionStatement (Group 1) の双方を漏れなく ID3 化して `aribb24.js v2` との互換性を向上。
  - `StreamBaseModel` から CJS/ESM 防衛アンラップハックを撤廃し、型安全な内部モジュールへ一本化。
- **EIT（番組情報テーブル）セクション解析 & ARIB STD-B24 文字列デコーダーの新設**:
  - `packages/arib-probe` に `decodeAribString` を新設。ISO/IEC 2022 規格に完全準拠し、4 スロット（G0..G3）の独立管理、GL/GR ロッキングシフト、SS2/SS3（シングルシフト）、ひらがな・カタカナ特殊記号（`「`、`」`、`ー` 等）の Unicode 直接マッピング、および ARIB 囲み文字外字（`[字]`, `[デ]`, `[多]` 等）のゼロ依存高速デコードを実装。
  - EIT present/following (Table ID 0x4E/0x4F, PID 0x0012) のセクションデコーダー `decodeEitSection` を実装し、`TsProbe` から番組情報やイベントリレー記述子を放送波からリアルタイムに `eit` イベントで受信可能に。
  - `TsSectionAssembler` の耐障害性: ハードウェアビットエラーパケット（TEI=1）の即時破棄、未同期 `pointer_field` プレフィックスの安全なスキップ、4096バイト超過セクション長の境界値保護を内包。
- **動画プレイヤーおよび録画詳細でのドロップ発生タイムコード可視化 & シーク連携**:
  - `client/src/lib/utils/dropLog.ts`: ドロップログのタイムコード（PCR 経過時間）をパースし、密集ドロップをクラスタリングするユーティリティを新設。
  - `VideoControls.svelte` / `VideoPlayer.svelte`: シークバー上にドロップ発生ポイントをマーカー（ピン）として視覚化。ホバーで詳細ツールチップを表示し、クリックで該当箇所へ直接シーク可能に。ドロップピンをストリーム種別（映像: 赤、音声: 橙、字幕: 水色、制御情報/その他: 灰）に応じて色分け表示。
  - `Watch.svelte`: 録画再生時にドロップログを自動取得してプレイヤーに供給。
  - `RecordedDetail.svelte`: ドロップログモーダル内に「発生タイムライン」一覧を表示し、各発生位置とストリーム種別バッジ（`[映像]`, `[音声]`, `[字幕]`）を一目で把握可能に。
- **放送波 TS ストリーム（EIT）直接監視による録画中リアルタイム番組延長・イベントリレー即時検知**:
  - `packages/arib-probe` の `decodeEitSection` に ARIB STD-B10 `event_group_descriptor` (Tag `0xD6`) の解析を追加し、イベントリレー情報（他チャンネル移行・マルチ編成）の取得に対応。
  - `DropCheckerModel` に `on('eit')` / `off('eit')` を新設し、録画ストリームの `TsProbe` から EIT イベントを購読可能に。
  - `RecorderModel` で録画中にストリーム内の EIT present/following をリアルタイム監視。Mirakurun API への定期ポーリングを待つことなく、放送波からミリ秒単位で「番組延長（終了時刻の伸長）」「イベントリレー」を即座に検知し、予約情報（`reserve`）・録画中レコード（`recorded`）およびリレータイマーを自動更新（番組タイトルは Mirakurun の正規化タイトルを SSOT として保持）。
  - イベントリレー検知時は Mirakurun REST API の EPG 更新遅延をバイパスし、TS 記述子から取得した `networkId` / `serviceId` / `eventId` を直接用いて即座に移行先番組の予約作成を発行。
  - `RecorderModel.setEventRelayTimer` における過去終了時刻ガード（`now >= reserve.endAt`）および 32-bit 最大タイマー値クランプによる Node.js `TimeoutOverflowWarning` の防止。
- **放送波 PMT / EIT 音声記述子（`audio_component_descriptor` 0xC4）解析による録画メタデータの実測値同期**:
  - `packages/arib-probe` に `audio_component_descriptor`（Tag 0xC4）のデコーダーを新設し、PMT の ES 記述子ループおよび EIT（PID 0x0012）の番組記述子ループの双方から音声メタデータをデコード可能に。主/副音声（デュアルモノラル 0x02）、ステレオ（0x03）、5.1ch サラウンド（0x09）、言語コード（`jpn`, `eng` 等）、サンプリングレート（48kHz 等）および音声説明テキストを抽出。
  - `RecorderModel` で PMT / EIT イベントをリアルタイム購読し、録画中および録画完了時に `recorded.audioComponentType` および `recorded.audioSamplingRate` へ実測値を即座に同期（`recordedDB.updateProgramInfo`）。EPG 情報が未設定の番組や時刻指定予約でも実放送波に即した音声メタデータを記録し、エンコーダーへの正確なパラメータ伝達（二重音声分離等）を支援。

### Fixed
- **前番組延長（野球等）に伴う後続番組の録画保護・開始繰り下げ（Delay）追従・放送波待機**:
  - `RecorderModel.prepRecord()`: 録画準備時に Mirakurun から最新の番組情報を取得し、前番組の延長により開始時刻が未来へ繰り下げられている場合、予約時刻（`reserve.startAt`, `reserve.endAt`）を更新してタイマーを新開始時刻へリスケジュール。無駄なチューナー専有を防止。
  - `RecorderModel.doRecord()`: Mirakurun の `getProgramStream` 接続後、レガシー EPGStation が持っていた 5 秒固定タイムアウト（前番組放送中に Mirakurun がデータ提供を待機している間に録画失敗と判定して予約を強制破棄していた問題）を抜本解決。番組指定予約において Mirakurun との接続が維持されている間、定期的に番組情報を確認しながら放送波上での番組開始（EIT present 一致）を安全に待機。待機中に繰り下げ確定を検知した場合はタイマーを新時刻へリスケジュールし、目的番組のパケットが到着した瞬間にクリーンに録画を開始。
- **番組延長・繰り下げ時のチューナー競合（isConflict）即時再調停**:
  - `ReservationManageModel.recheckConflicts()` を新設。番組延長（EIT）や繰り下げ（prepRecord / doRecord 待機中）が発生した時間枠に対して平面走査法によるシミュレーションを即座に再実行。
  - チューナー不足による競合状態の変化を検知し、DB更新および `reserveEvent.emitUpdated(diff)` を送出。次回の定期EPG更新を待たずにUI（番組表・予約一覧）や録画実行エンジン（`RecordingManageModel`）へリアルタイムに競合情報を反映。
  - `RecordingEvent.emitRecheckConflicts` / `EventSetter` を介した疎結合なイベント駆動アーキテクチャにより、循環依存を排除して実装。
- **HLS ストリーム停止時におけるファイル削除レースコンディション（ENOENT）例外の解消**:
  - `HLSFileDeleterModel.deleteFile()` において、`.catch()` にエラーハンドラが渡されていなかったため、ffmpeg 等により先行削除されたセグメントファイル（`.ts`）が存在した場合に `ENOENT` 未処理例外がスローされ、ストリーム停止処理（`stop()`）がクラッシュしていた不具合を修正。`try ... catch` により `ENOENT` を安全に許容し、`path.join` によるパス結合の安全性を向上。
- **TOT/TDT（放送時刻）デコーダーの高速化 & タイムゾーン非依存テスト化**:
  - `packages/arib-probe` の `decodeMjdBcdTime` における Date 生成処理を文字列結合・パースから `Date.UTC` に最適化。単体テストにおいて実行環境のタイムゾーン（`getHours()`）依存のアサーションを排し、環境に左右されない UTC ISO 8601 文字列（`toISOString()`）および UTC メソッドによる厳格な検証へ刷新。

### Changed
- **外部依存パッケージのマイナー更新および不要パッケージ整理**:
  - `inversify`: `6.0.2` ➔ `6.2.2`
  - `eslint`: `10.11.0` ➔ `10.12.0`
  - `@types/node`: `24.13.6` ➔ `24.19.1`（ルート・クライアント共通）
  - `@lucide/svelte`: `1.50.0` ➔ `1.51.0`（クライアント）
  - 非推奨スタブパッケージ `@types/socket.io` を削除（`socket.io` v4 本体の組み込み型定義へ一本化）
  - Flat Config 移行に伴い不要となった旧形式アダプタ `@eslint/eslintrc` を削除
  - `@playwright/test` と二重登録されていた単体パッケージ `playwright` を削除（`@playwright/test` 内包 CLI に集約）
  - `eslint.config.mjs` で直接インポートされていた `globals` を正規の devDependencies（`17.13.0`）として明示登録
- **レガシー互換スクリプトの完全撤廃**:
  - 旧 EPGStation 時代の名残だった `npm run all-install` スクリプトを完全撤廃（npm workspaces による標準の `npm install` へ完全一本化）し、README およびドキュメントの不要な互換性注記を削除。
- **コード品質向上のためのタイポ修正**:
  - `StreamBaseModel` 等における長年のタイポプロパティ名 `id3MetadataTransoform` を `id3MetadataTransform` に修正。

## [0.1.0-beta.4] - 2026-10-02

### Changed
- **クライアント側依存パッケージのマイナー更新および型定義の統一**:
  - `@lucide/svelte` を `1.50.0` に更新。
  - `@types/node` をプロジェクト全体の実行環境（Node.js v24）に合わせて `24.13.6` に統一（26 系からの整合・重複排除）。

### Fixed
- **予約一覧でのキャンセル・各種操作時における画面リロード（先頭スクロール）の解消**: 全タブ（すべて/重複/スキップ/競合）において予約キャンセル・予約復活・録画停止・設定更新を実行した際、全画面ローディング（`<LoadingState>`）による DOM 破棄・再構築が発生してスクロール位置がページ先頭にリセットされる不具合を修正。サイレント再取得（`fetchReserves(true)`）への移行、Keyed each ブロック（`item.id`）による確実な差分適用、および操作中アイテム単位でのボタン disabled 制御を適用し、スクロール位置を完全に維持。

## [0.1.0-beta.3] - 2026-09-30

### Added
- **動画プレイヤー再生中のマウスカーソル自動非表示**: 再生中にマウス無操作が約3.5秒続いた際、コントロールバーのフェードアウトと連動してプレイヤー上のマウスカーソルを自動非表示（`cursor-none`）化。マウス移動や一時停止で即座に再表示。
- **録画一覧のコントローラブルページネーション**: ページ番号直接入力フォーム＋「Go」ボタン、最初・最後ジャンプを備えたコントローラブルページャーを導入。
- **録画一覧の表示件数セレクター**: 1ページあたりの表示件数を `10 / page`, `25 / page`, `50 / page`, `100 / page`（デフォルト: 50）から選択可能にし、`localStorage` 永続化および URL クエリ（`?limit=...`）と同期。

### Changed
- **依存パッケージの最新安定版更新と脆弱性解消**: `hono` (4.13.12), `@hono/node-server` (2.1.3), `mirakurun` (4.1.5), `mysql2` (3.24.5), `vite` (8.3.2), `vitest` (5.0.3), `@typescript-eslint/*` (8.71.0), `lint-staged` (17.6.0), `@lucide/svelte` (1.49.0), `@types/node` (24.13.6) へ更新し、推移的依存の脆弱性（`brace-expansion`, `dompurify` 等）を解消。
- **全画面のマークアップ近代化と CSS Flexbox Gap への全面移行**: レガシーな `space-y-*` マージンハック（非表示要素と競合して末尾に不要マージンを生じさせていた真因）を全画面（録画、予約、ルール、ルール編集、ダッシュボード、番組検索、放送中、エンコード、ログ、手動予約、録画詳細、視聴、ナビゲーション）で全廃し、モダン Web 標準の `flex flex-col gap-*` に全面移行。番組表（`Guide`）やログ（`Logs`）、録画一覧（`Recorded`）のハードコード `calc()` / 強制 `min-h` を撤廃し、Flexbox 残余領域自動充填（`flex-1 min-h-0`）とコンテンツ本来の高さ（Intrinsic Sizing）に再構築。
- **全画面共通のスマホ下部余白とセーフエリア最適化**: 従来の `pb-safe` によるベースパディング上書き（余白0px化）を解消し、`pb-safe-8`（32px + セーフエリア加算）を新設。全画面において、スマホ表示時のスクロール最下部に程よい息継ぎ余白を確保し、iPhone 等のホームバー環境でも確実に保護。
- **録画一覧のページャー・コンテンツ間余白最適化**: 上部・下部ページャーと録画一覧コンテンツが接触する問題を解消するため、セクションコンテナに垂直ギャップ（`gap-4 sm:gap-5`）を配備し、下部ページャーに `pt-2` を追加して適正なマージンを確立。
- **モバイル特化のページング時スクロール挙動改善**: スマホ表示（幅 768px 未満）でのページング時に縦積みフィルター群を自動スクロールアウトして上部ページャーを画面上端へ吸着スクロールするよう最適化。PC 表示では視線ブレを防止するため位置を維持。
- **アクションボタン語彙体系・アイコン設計の全面標準化（3大操作パターンと体言止め原則）**:
  - 全画面に散在していた表記揺れ（「予約」「予約追加」「手動予約」「録画予約する」「新規作成」等）を、操作のメンタルモデルに基づき **3つの基本パターン** に完全体系化：
    1. **枠追加の導線（編集画面を開く）**: `[＋]` アイコンを伴う体言止め（`[＋] 予約追加`, `[＋] ルール追加`）
    2. **画面内での確定（フォーム・モーダル送信）**: 文脈が自明なためアイコン・対象名を排し、新規は `登録`、既存変更は `更新`
    3. **番組からの直接予約（即時実行）**: 編集をスキップするワンタップ予約として `録画予約` に統一（番組表・放送中・番組検索）
  - **体言止め・デバイス間統一原則**:
    - 助詞（「を」「へ」）や動詞活用（「する」「追加した」「見る」）を全廃し、簡潔な体言止めに統一（例: `ルール編集`, `設定更新`, `視聴`, `重複判定追加`, `重複判定除外`, `保護`, `削除`、矢印アイコン付きリンクの `すべて`）。
    - PC / スマホ間での文言出し分け（PC: `保護する` / スマホ: `保護` 等）を廃止し、全画面幅で統一。

### Fixed
- **予約一覧およびモバイル小画面での横スクロール・要素見切れの完全解消**:
  - `FilterTabs.svelte` のパディング・ギャップ最適化（`px-2`, `gap-1`）、ピル型バッジの丸括弧排除、およびセグメンテッド配置（`flex-1 sm:flex-initial justify-center`）により、予約一覧の4タブ（すべて/重複/スキップ/競合）が幅 360px 端末でも1行に美しく完全収容されるよう修正。
  - `Button.svelte` において `sm:hidden` 等のブレークポイント付き display ユーティリティ判定を適正化し、全ボタンに `whitespace-nowrap` を付与。スマホ表示時に「予約追加」ボタン等のアイコンとテキストが意図せず 2 行に折り返される問題を解消。
  - `RuleEdit.svelte` の検索対象期間（`datetime-local` ピッカー）をスマホ時に縦並び（`flex-col sm:flex-row`）へレスポンシブ化し、全11画面における不要な横スクロール・はみ出しをゼロ化。
  - `Recorded.svelte` の複数選択フローティングバーにおいて、各ボタン・要素に `shrink-0` と `whitespace-nowrap` を付与し、ボタン高さを画面全体のスケール感に調和した標準サイズ（モバイル: `h-9` / PC: `h-10`）へ一回り拡大。アイコン（18px/16px）、フォントサイズ（`text-sm`）、およびセパレータ（`h-5`/`h-6`）を適正化し、タップしやすさと視認性を向上。モバイル狭小画面（360px〜390px）での文字縦折れ・アイコン押し潰れを解消し、削除ボタンを体言止めの「削除」にシンプル化するとともに左右に垂直セパレータを配置して視覚的分離を強化。
- **録画一覧（テーブル表示）の操作ボタン押下時における詳細画面誤遷移の解消**: テーブル行（`<tr>`）のクリック遷移イベントが再生・保護・削除ボタンに伝播（バブリング）していた問題を解消し、削除等の操作時に不要な詳細画面遷移が発生しないよう修正。
- **録画詳細画面の 404 エラー復帰時における検索・フィルター状態保持**: 録画詳細で番組情報が存在しない場合に固定パス（`/recorded`）へ戻るのではなく、直前の検索条件・ジャンル・ページネーションを保持した一覧 URL へ安全に復帰するよう最適化。

---

## [0.1.0-beta.2] - 2026-09-28

### Added
- **録画ファイル移動・DB更新ツール (`npm run move-recorded`)**: 録画ファイルのディレクトリ移動、ワイルドカード・拡張子フィルタ、DB パス一括同期、安全チェック機構を配備。
- **アーキテクチャ近代化 Phase 1〜3**:
  - **Graceful Shutdown**: SIGINT / SIGTERM 時の録画中ストリーム・ファイル書き込み安全フラッシュ（`RecordingManageModel.stopAll()`）、実録画時間（duration）確定、DB コネクション安全切断、2回目シグナル即時終了シーケンス。
  - **ストリーミングバックプレッシャー制御**: Node.js 17+ 標準の `Readable.toWeb` による Web Streams 自動バックプレッシャー制御とクライアント切断時のリソース即時解放機構。
  - **プロセス間通信 (IPC) の型安全化**: 引数型 `IPCArgsMap` / 戻り値型 `IPCResponseMap` によるジェネリクス型 RPC と Discriminated Union 化による `<any>` 完全撤廃。
  - **軽量・高速非同期ロガー**: `log4js` を完全撤廃し、`rotating-file-stream` への置換およびディスクフル・競合時のサーキットブレーカー（自動一時サスペンド）機構を導入。
- **UI デザインシステム標準化**: Svelte 5 共通コンポーネント群（`Button`, `IconButton`, `Divider`, `Input`, `Select`, `Textarea`, `Checkbox`, `Card`, `Badge`, `SearchInput`, `FilterTabs`, `PageHeader`, `ReadOnlyGuard`, `LoadingState`, `EmptyState`）を全面配備。
- **単体・E2E テストの大幅拡充**: Vitest 単体テストが計 748 件に到達。Playwright E2E テスト（リードオンリーモード、ダッシュボード、予約一覧、オンエア、ルール編集等）を拡充。

### Changed
- **npm workspaces によるパッケージ管理の一元化**: ルート `package.json` に `"workspaces": ["client"]` を設定し、`package-lock.json` を一元ロック（重複 76 パッケージ削減）。
- **レガシー `namespace` 構文の廃止と `node:fs/promises` 移行**: `FileUtil`, `ProcessUtil`, `Util` の手動 Promise コールバックラップを全廃し、Node.js 22 標準 API へ一本化。安全な `rename` / `EXDEV` 時フォールバックを確立。
- **予約一覧 (`/reserves`) の視認性向上**: タブ並び順を「すべて・重複・スキップ・競合」に再編し、左端アクセントボーダー（`border-l-4`）とステータス別背景色分け（緑・灰・赤・ローズ）を導入。
- **ダッシュボード (`/`) のヘッダー操作フォント統一**: ストレージ容量・予約警告アコーディオン等のヘッダー操作ボタンを `text-sm` に統一。直近予約一覧を最新 10 件に制限。
- **録画中 3 択操作ハンドラーの一元化**: 4 画面（Dashboard, Guide, Reserves, OnAir）で重複していた 3 択停止（完了保存・中断保存・取り消し破棄）処理を共通モジュール（`recording.ts`）に集約。
- **Tailwind CSS Utility-First 原則の徹底**: `app.css` の独自クラス（`.btn-*`, `.form-*`, `.divider-v`, `.card-base` 等）を完全撤廃。
- **ドキュメント仕様体系の実装実態完全同期**:
  - `docs/dev/api.md`: 未記載だった録画中 3 択制御 API (`/api/recording`) の仕様を追記（Swagger や他文書と重複する一覧等は排して簡潔化）。
  - `docs/dev/database.md`: `rule` / `reserve` の優先度カラム `priority`（デフォルト: 5）の ER 図・スキーマ定義への反映、および既存 EPGStation DB からの非破壊自動マイグレーション機構の明記。
  - `docs/dev/reservation-algorithm.md`: 手動予約ソート順序（手動時刻指定予約 ＞ 手動個別番組予約 ＞ ルール予約）の実装実態との整合・修正。
  - `docs/dev/ui_spec.md`: アクションボタン仕様の記述を Svelte 5 共通コンポーネント規格（`Button size="compact"`, `IconButton`, `Divider`）へ完全統一。
  - `docs/dev/architecture.md`: データベース互換性と `priority` カラム自動追加機構の記述同期。
- **ドキュメント全体の表現適正化**: 「超高速」「圧倒的」などの過度な誇張表現を全廃し、客観的で落ち着いた技術的表現へ統一。
- **録画アーカイブ管理件数の想定スケール引き上げ**: ドキュメント全体（README, ui_spec, database, architecture, configuration 等）における録画管理規模の表記を「15,000 件」から「**10万件規模**」へ更新。

### Fixed
- **大容量動画配信時のデッドロック回避設計の恒久保護**: `@hono/node-server` の Web Streams バックプレッシャーストールを防止するため、Node.js ネイティブ `stream.pipe(outgoing)` と `createAlreadySentResponse()` による Symbol 削除ガードを保護・文書化。
- **放送中画面 (`/onair`) の非放送チャンネル適正化**: 未来番組が誤って「現在放映中」として表示される不具合を修正し、「放送休止中」表示と次番組予約を適正化。
- **トランスコード配信切断時の ffmpeg stdin EPIPE エラーハンドリング**: クライアント離脱時の `uncaughtException: Error: write EPIPE` を安全に吸収。
- **ルール編集画面のチェックボックス配置**: 録画オプションチェックボックスの折り返し・縦並び配置の適正化。

---

## [0.1.0-beta.1] - 2026-09-01

### Added
- EPGDeck 初回パブリックベータリリース。
- Node.js 22 (ESM)、Hono (RPC)、Svelte 5 (Runes)、Tailwind CSS v4、Drizzle ORM を採用した録画・放送視聴プラットフォーム。
- EPGStation (SQLite / MySQL) との 100% データ互換性。
- ARIB STD-B24 字幕表示（ID3 Timed Metadata / WebVTT）、M2TS-LL 低遅延ストリーミング。
- 10万件規模の大規模録画アーカイブ対応（サムネイル階層化シャーディング、年月ジャンプ）。
- リードオンリーモード（閲覧専用モード）。
