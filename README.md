# EPGDeck

連続稼働を前提とした録画管理と、PC・スマートフォン・タブレット（PWA）から直感的に扱える操作盤（Deck UI）を目指した、[Mirakurun](https://github.com/Chinachu/Mirakurun) 対応のテレビ録画・放送視聴プラットフォームです（[EPGStation](https://github.com/l3tnun/EPGStation) からフォーク・再構築され、既存の録画・予約データベースからの移行に対応）。

Node.js + Hono + Drizzle ORM のバックエンドと、Svelte 5 + Tailwind CSS v4 の Web インターフェイスで構成されています。

## スクリーンショット

誤操作を防止する「**リードオンリー（閲覧専用）モード**」と、保護・削除・管理が行える「**管理者モード**」をワンクリックで切り替え可能です。

<table>
  <tr>
    <td width="50%" align="center">
      <b>管理者モード（録画保護・削除・一括操作）</b><br>
      <img src="docs/img/recorded_card.webp" alt="録画一覧（管理者モード）">
    </td>
    <td width="50%" align="center">
      <b>リードオンリーモード（誤操作防止・安全な視聴）</b><br>
      <img src="docs/img/ro_recorded_card.webp" alt="録画一覧（リードオンリーモード）">
    </td>
  </tr>
</table>

<details>
  <summary><b>その他の画面スクリーンショット一覧（クリックで展開）</b></summary>
  <br>

  <h3>🛡️ リードオンリー（閲覧専用）モード</h3>
  <p>家族共有や公共端末での誤操作（誤削除・予約変更）を防ぐセキュアな表示モードです。</p>
  <table>
    <tr>
      <td width="50%" align="center">
        <b>番組表（リードオンリー）</b><br>
        <img src="docs/img/ro_guide.webp" alt="番組表（リードオンリー）">
      </td>
      <td width="50%" align="center">
        <b>予約一覧（リードオンリー）</b><br>
        <img src="docs/img/ro_reserves.webp" alt="予約一覧（リードオンリー）">
      </td>
    </tr>
    <tr>
      <td colspan="2" align="center">
        <b>録画一覧（リスト表示 / リードオンリー）</b><br>
        <img src="docs/img/ro_recorded_list.webp" alt="録画一覧（リスト表示 / リードオンリー）">
      </td>
    </tr>
  </table>

  <h3>⚙️ 管理者モード</h3>
  <p>ダッシュボード、番組検索、ルール作成、エンコード、システムログなどフル機能を操作できます。</p>
  <table>
    <tr>
      <td width="50%" align="center">
        <b>ダッシュボード</b><br>
        <img src="docs/img/dashboard.webp" alt="ダッシュボード">
      </td>
      <td width="50%" align="center">
        <b>番組表（ライトテーマ / 管理者モード）</b><br>
        <img src="docs/img/guide_light.webp" alt="番組表（ライトテーマ）">
      </td>
    </tr>
    <tr>
      <td width="50%" align="center">
        <b>録画詳細・プレイヤー</b><br>
        <img src="docs/img/recorded_detail.webp" alt="録画詳細・プレイヤー">
      </td>
      <td width="50%" align="center">
        <b>放送中（全局の現在・次番組俯瞰＆即時視聴）</b><br>
        <img src="docs/img/onair.webp" alt="放送中">
      </td>
    </tr>
    <tr>
      <td width="50%" align="center">
        <b>予約一覧（重複調停・録画中3択操作）</b><br>
        <img src="docs/img/reserves.webp" alt="予約一覧（管理者モード）">
      </td>
      <td width="50%" align="center">
        <b>ルール管理</b><br>
        <img src="docs/img/rules.webp" alt="ルール管理">
      </td>
    </tr>
    <tr>
      <td width="50%" align="center">
        <b>ルール作成・編集</b><br>
        <img src="docs/img/rules_edit.webp" alt="ルール作成・編集">
      </td>
      <td width="50%" align="center">
        <b>番組検索</b><br>
        <img src="docs/img/search.webp" alt="番組検索">
      </td>
    </tr>
    <tr>
      <td width="50%" align="center">
        <b>録画詳細（関連録画・メタ情報）</b><br>
        <img src="docs/img/recorded_detail_related.webp" alt="録画詳細（関連録画）">
      </td>
      <td width="50%" align="center">
        <b>エンコード一覧・進捗</b><br>
        <img src="docs/img/encode.webp" alt="エンコード一覧・進捗">
      </td>
    </tr>
    <tr>
      <td colspan="2" align="center">
        <b>リアルタイムシステムログ追尾</b><br>
        <img src="docs/img/logs.webp" alt="リアルタイムシステムログ追尾">
      </td>
    </tr>
  </table>
</details>

---

## 特徴 ＆ 主な機能

### 📺 日常の使い勝手を重視した UI (Deck UX)
- **自己説明的な UI と一貫した操作体系**: マニュアルに頼らず自然に扱える画面設計。3大アクション語彙（枠追加／画面内確定／直接予約）と体言止め原則による一貫した表記・フィードバック。
- **ダッシュボード (`/`)**: 録画中・最新録画・直近予約を 2 カラムで一望。ストレージ容量も統合表示。
- **放送中 (`/onair`)**: 全局の現在番組と次番組を表形式で俯瞰。ワンクリック視聴、現在番組の即時録画・停止、次番組予約。
- **番組表 (`/guide`)**: 全放送波横並びのコンパクトグリッド、朝4時起点境界、ARIB準拠の日付ナビ、現在時刻ジャンプ。
- **録画一覧 (`/recorded`)**: **10万件規模の録画アーカイブ対応**（年月ジャンプ、ジャンルピル、カード/テーブル切替、保護トグル、複数選択一括削除、ルール別絞り込み）。
- **予約一覧 (`/reserves`)**: 予約取消・スキップ/復活、**録画中番組の3択操作（完了/中断/破棄）**。
- **ルール管理 (`/rule`)**: 実予約数バッジ、キーワード絞り込み、詳細な検索条件・時間指定に対応した作成・編集（`/rule/edit`）。
- **エンコード (`/encode`)**: キュー（待機あり時のみ先頭表示）・エンコード中・直近の完了（最大10件）表示、進捗表示、キャンセル操作、番組名クリックによる録画詳細遷移。
- **システムログ (`/logs`)**: Web 画面上でのリアルタイムログ追尾（`tail -f` 相当）、レベル・キーワード検索。
- **統合動画プレイヤー**: 直角デザイン、[aribb24.js][] による ARIB 字幕/文字スーパー表示、[mpegts.js][] 低遅延ライブ視聴、HLS シーク最適化、タッチ操作保護。
- **安全な操作設計**: 家族共有や公共端末での誤操作を防ぐ**リードオンリーモード**、破壊的操作の物理的分離。

### ⚙️ エンコード機能 ＆ 運用の安定性
- **柔軟なエンコード処理 (`@epgdeck/enc-helper` / `config/enc_helper.js`)**:
  - 二重音声（Dual-mono）の自動判定とステレオ分離。
  - 地デジ 1440x1080 のアスペクト比（16:9）自動補正（`setsar=4/3` / `16:9` 正方形リサイズ）。
  - 動画長検証（`verifyDuration`）による元 TS 誤削除防止・保護安全機構。
  - ハードウェア支援プリセット（VAAPI, Intel QSV, NVIDIA NVENC）同梱。
- **安定した録画・配信基盤**:
  - SIGINT/SIGTERM 時の安全なストリーム停止・DB 切断を行う Graceful Shutdown。
  - Web Streams による自動バックプレッシャー制御とクライアント切断時の即時リソース解放。
  - 10万件規模に対応するサムネイル階層化（シャーディング）とファイルシステム保護。
- **REST API & リアルタイム同期**:
  - Hono REST API / Swagger UI サポート。
  - Socket.IO による録画状態・予約更新・エンコード進捗の全クライアント自動同期。

[aribb24.js]: https://github.com/monyone/aribb24.js
[mpegts.js]: https://github.com/xqq/mpegts.js

---

## 動作環境

-   Linux / macOS
-   [Node.js](http://nodejs.org/) : `^22.12.0 ~ v26.x`（推奨ランタイム: **`v26.x`**、後方互換として `v24.x` および `v22.x` も完全サポート。リポジトリ内に `mise.toml` を同梱しており、[mise](https://mise.jdx.dev/) を用いた環境構築・検証にも完全対応しています）
-   [Mirakurun](https://github.com/Chinachu/Mirakurun) : **`v4.1.x`** 動作確認済み（推奨）。※ [mirakc](https://github.com/mirakc/mirakc) はコード互換処理を含みますが実機未検証です

-   いずれかのデータベース
    -   [SQLite3](https://www.sqlite.org/)（設定不要、Drizzle ORM で自動管理）[標準]
    -   [MySQL](https://www.mysql.com/jp/) ([MariaDB](https://mariadb.org/))【推奨】※文字コードは utf8mb4
-   [FFmpeg](http://ffmpeg.org/)（Web 視聴や標準エンコードは通常の FFmpeg で動作。MP4 内に字幕を埋め込む場合のみ `--enable-libaribb24` 対応ビルドが必要）

---

## データベース ＆ 設定互換性ポリシー

### データベース (SQLite / MySQL)
EPGDeck は **EPGStation (v2.10.0) のデータベース構造に対応** しています。
* **新規インストール**: 初回起動時に EPGStation 互換の全テーブル・カラム・インデックスが自動生成されます。
* **既存データ移行**: 既存の EPGStation の SQLite（`data/database.db`）や MySQL をそのまま指定して起動するだけで、録画・予約・ルールを保持したまま移行できます。

### 設定ファイル (`config/config.yml`)
EPGDeck では、システム構成に合わせて設定ファイルを機能別（`server`, `database`, `log`, `epg`, `recording`, `encode`, `hooks`, `urlscheme`, `streaming`, `kodi`, `readOnly`）にカテゴリ分けした構造を採用しています。
* EPGStation 形式の `config.yml` とは設定キーの階層構造が異なります。
* セットアップ時は、同梱されている `config/config.yml.template` を `config/config.yml` にコピーして設定を行ってください。
* 設定の詳細は **[設定ファイル詳細マニュアル](docs/manual/configuration.md)** を参照してください。

---

## リポジトリ構成

```
.
├── client/              # フロントエンド（Svelte 5 + Vite + Tailwind CSS v4）
│   └── src/
│       ├── lib/         # 共通コンポーネント、状態管理ストア、ユーティリティ
│       └── routes/      # 各画面ルート（ダッシュボード、番組表、録画一覧、ログ等）
├── config/              # 設定ファイルテンプレート、エンコードプリセットスクリプト
├── docs/                # 利用者向けマニュアル（manual/）および開発者ガイド（dev/）
├── packages/            # 内部共有パッケージ（npm workspaces）
│   ├── arib-probe/      # ゼロ依存・Pure TS の ARIB STD-B24/TR-B14/TR-B15 TS ストリーム解析器
│   └── enc-helper/      # 型安全な FFmpeg トランスコード・メディア解析エンジン (@epgdeck/enc-helper)
├── src/                 # バックエンド（Node.js + Hono + Drizzle ORM）
│   ├── db/              # Drizzle ORM スキーマ定義（SQLite / MySQL）
│   └── model/           # ドメインモデル、録画・配信制御、Hono API ルート
└── test/                # 自動テストスイート
    ├── e2e/             # Playwright E2E テスト
    └── unit/            # Vitest 単体テスト
```

## ドキュメント & 変更履歴

詳細なマニュアルおよび開発者向けガイドは **[ドキュメントポータル (docs/)](docs/README.md)**、リリースごとの詳細な変更履歴は **[CHANGELOG.md](CHANGELOG.md)** を参照してください。

- **[Linux / macOS 用セットアップマニュアル](docs/manual/setup.md)**
- **[設定ファイル詳細マニュアル](docs/manual/configuration.md)**
- **[ロギングシステム仕様 & リアルタイムビューア](docs/manual/logging.md)**
- **[エンコードシステム仕様書 & 設定マニュアル](docs/manual/encoding.md)**
- **[リバースプロキシ設定ガイド (Nginx)](docs/manual/reverse-proxy.md)**
- **[開発環境スタートガイド](docs/dev/getting-started.md)**
- **[アーキテクチャ近代化ロードマップ 兼 意思決定記録 (ADR)](docs/dev/modernization-roadmap.md)**
- **[トラブルシューティング / FAQ](docs/manual/troubleshooting.md)**

---

## インストール & アップデート方法

### インストール

```bash
git clone https://github.com/knzfujii/EPGDeck.git
cd EPGDeck
npm install
npm run build
```

### アップデート

```bash
git pull
npm install
npm run build
```

---

## 動作確認

-   ブラウザから `http://<IPaddress>:<Port>/` にアクセスする
-   curl や wget で API を確認

    ```bash
    curl -o - http://<IPaddress>:<Port>/api/version
    ```

### ログの確認

EPGDeck は非同期ファイルローテーション（`rotating-file-stream`）とカラーコンソールによる統合ロギングを採用しており、Web UI の **`/logs`（システムログ画面）** からリアルタイムにログを確認できます。
ファイルログは設定に応じて `logs/epgdeck.log` に集約出力されます。詳細は **[ロギングシステム仕様](docs/manual/logging.md)** を参照してください。


---

## クライアント向け設定

### URL Scheme

EPGDeck 上の動画再生を OS 上の外部アプリケーション（VLC、IINA、PotPlayer 等）で行うことができます。

-   [config.yml 内の設定 (iOS, Android, macOS, Windows)](docs/manual/configuration.md#8-urlスキーム設定-urlscheme)
-   [macOS 用の URL Scheme 設定方法](docs/manual/client-integration/mac-url-scheme.md)
-   [Windows 用の URL Scheme 設定方法](docs/manual/client-integration/windows-url-scheme.md)

---

## データベースのバックアップとレストア

データベースに含まれる予約情報・録画済み番組情報・録画履歴・自動録画ルールをバックアップ / レストア可能です。

### バックアップ

```bash
npm run backup FILENAME
```

### レストア

```bash
npm run restore FILENAME
```

### サムネイル階層化マイグレーション
EPGStation から移行したフラットなサムネイル画像を `00/`〜`99/` のサブディレクトリ階層へ一括再配置・DB更新します。

```bash
npm run migrate-thumbnails [-- --dry-run]
```

### 録画ファイル移動・DB更新ツール
特定のキーワードやワイルドカードに合致する録画動画ファイルを別のストレージ（親ディレクトリ）やサブディレクトリへ安全に移動し、データベース（`video_file`）のパス情報を一括更新します。

- **高速 ＆ 可視化**: 同一ドライブ間は一瞬でアトミックに移動（`rename`）、異ドライブ間は大容量転送時のリアルタイム進捗バー（％、転送量）を表示。
- **柔軟なパターン ＆ 拡張子指定**: 部分一致だけでなくワイルドカード（`*キーワード*.mp4`）や正規表現（`-E`）、拡張子絞り込み（`-e mp4`）に対応（全件誤移動を防ぐため検索キーワードの指定は必須）。
- **上書き破壊防止（コリジョン保護）**: 移動先パスに既に別ファイルが存在する場合は安全にスキップし、既存ファイルを上書き破壊しません。
- **高精度 dry-run**: 実ファイルの存在確認を行い、移動予定・欠落（Missing）・コリジョン（Collision）・自己修復（Self-Heal）を正確に事前シミュレーション。
- **安全な空フォルダ掃除**: 移動完了後に空になった親フォルダを安全に自動削除（`--keep-empty-dirs` で保持も可能、ルートは絶対保護）。
- **トランザクション保護**: 万が一 DB 更新に失敗した場合は移動先から元へファイルを自動復元（ロールバック）。

```bash
# 対話形式で実行（検索キーワード、対象拡張子、移動元・移動先ストレージ、dry-run などを順に入力）
npm run move-recorded

# 引数を指定してシミュレーション（dry-run）
npm run move-recorded -- "*キーワード*.mp4" --src 1 --dst 2 --dest-relpath "anime" --dry-run

# MP4 のみ絞り込んで移動（TS は移動元に残す）
npm run move-recorded -- "キーワード" --ext mp4 --src 1 --dst 2 --dest-relpath "anime"

# 空フォルダを残して移動したい場合
npm run move-recorded -- "キーワード" --src 1 --dst 2 --keep-empty-dirs

# オプション一覧の確認
npm run move-recorded -- --help
```

---

## Tips

### RAM ディスク（`/dev/shm`）の活用による SSD 寿命保護
HLS ストリーミング配信やトランスコード時の一時ファイルを RAM ディスク上に配置することで、SSD への書き込み負荷（TBW 消耗）をゼロに抑え、快適な応答性を実現できます。詳細は **[RAM ディスク活用ガイド](docs/manual/ramdisk.md)** を参照してください。

### Kodi との連携

[Kodi](https://kodi.tv/) との連携に対応しています。詳細は [Kodi 連携ガイド](docs/manual/client-integration/kodi.md) を参照してください。

---

## Contributing

[CONTRIBUTING.md](.github/CONTRIBUTING.md)

## Licence

[MIT Licence](LICENSE)

