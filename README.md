# Notion - Google Sheets 双方向同期システム

## 概要
NotionのタスクデータベースとGoogleスプレッドシートを自動で双方向同期するGoogle Apps Script（GAS）です。

## 機能
- ✅ Notion ↔ スプレッドシート双方向同期
- ✅ 10分間隔の自動同期
- ✅ 競合解決（最終更新時刻ベース）
- ✅ エラーハンドリング & ログ機能
- ✅ 手動テスト実行

## セットアップ手順

### 1. 自動データベース作成（推奨）

**簡単！ワンクリックセットアップ**

1. [Google Apps Script](https://script.google.com/)で新しいプロジェクトを作成
2. `create_database.gs` の内容をコピー&ペースト
3. 以下のコマンドを実行：

```javascript
// ワンクリック完全セットアップ（データベース作成 + データ移行）
setupCompleteNotionDatabase();
```

これで以下が自動実行されます：
- ✅ Notionデータベース作成（全プロパティ設定済み）
- ✅ スプレッドシートの既存データを自動移行
- ✅ DATABASE_IDの自動取得

### 2. 手動データベース作成（従来方法）

<details>
<summary>手動で作成する場合はこちら</summary>

1. [Notionページ](https://www.notion.so/1ef62f2406598118b373d04e5a885cc5)を開く
2. `/database` と入力してデータベースを作成
3. 「タスク管理」という名前をつける
4. 以下のプロパティを追加：

| プロパティ名 | タイプ | 設定値 |
|-------------|--------|--------|
| No | Number | - |
| クライアント名 | Title | - |
| タスク名/案件名 | Text | - |
| カテゴリ | Select | 資料作成, リサーチ, データ整理, デザイン |
| 依頼日 | Date | - |
| 期限日 | Date | - |
| 優先度 | Select | 高, 中, 低, 1番, 2番 |
| 進捗状況 | Select | 進行中, 追加情報待ち, 確認待ち, 指示待ち, 未着手 |
| 進捗 | Number | - |
| 備考/コメント | Text | - |
| 最終更新 | Last edited time | - |
| スプレッドシート行番号 | Number | - |

</details>

### 3. DATABASE_ID設定

自動作成の場合、コンソールに表示される `DATABASE_ID` を `main.gs` の17行目に設定：

```javascript
NOTION_DATABASE_ID: 'ここに表示されたIDをコピー',
```

### 3. Google Apps Script設定

1. [Google Apps Script](https://script.google.com/) を開く
2. 新しいプロジェクトを作成
3. `main.gs` の内容をコピー&ペースト
4. プロジェクト名を「NotionSheets同期」に変更
5. 必要な権限を承認

### 4. 初期テスト

```javascript
// 設定確認
checkConfig();

// 手動テスト実行
testSync();

// トリガー設定
setupTrigger();
```

## 使用方法

### 手動同期実行
```javascript
syncNotionAndSheets();
```

### トリガー管理
```javascript
// トリガー設定（10分間隔）
setupTrigger();

// トリガー削除
deleteTrigger();
```

### ログ確認
スプレッドシートの「SyncLog」シートでログを確認できます。

## 設定情報

### 現在の設定
- **Notion Token**: `YOUR_NOTION_TOKEN`
- **スプレッドシート**: [タスク管理シート](https://docs.google.com/spreadsheets/d/YOUR_SPREADSHEET_ID/edit)
- **同期間隔**: 10分
- **ログシート**: SyncLog

## 同期ロジック

### データマッチング
1. スプレッドシート行番号
2. No（番号）
3. クライアント名 + タスク名の組み合わせ

### 競合解決
- 最終更新時刻を比較
- より新しいデータで上書き

### エラーハンドリング
- API呼び出し失敗時の再試行
- 詳細なログ記録
- 部分的な同期失敗時の継続処理

## トラブルシューティング

### よくある問題

1. **「NOTION_DATABASE_IDが設定されていません」エラー**
   - NotionデータベースのURLからIDを抽出して設定

2. **権限エラー**
   - GASの権限承認を再実行
   - Notion Integrationの権限確認

3. **日付フォーマットエラー**
   - スプレッドシートの日付列のフォーマットを確認

### ログ確認方法
1. スプレッドシートの「SyncLog」シートを確認
2. GASエディタの実行ログを確認

## 注意事項
- 個人アカウントでのテスト用
- 本番運用前に十分なテストを実施
- APIレート制限に注意（Notion: 3req/sec）

## 作成者
赤井大気 - 2025年9月17日
