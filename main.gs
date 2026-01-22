/**
 * Notion - Google Sheets 双方向同期スクリプト
 * 作成者: 赤井大気
 * 作成日: 2025年9月17日
 */

// 設定情報
const CONFIG = {
  // Notion設定
  NOTION_TOKEN: 'YOUR_NOTION_TOKEN',
  NOTION_DATABASE_ID: 'YOUR_NOTION_DATABASE_ID', // 作成後に設定
  
  // スプレッドシート設定
  SPREADSHEET_ID: 'YOUR_SPREADSHEET_ID',
  SHEET_NAME: 'シート1',
  HEADER_ROW: 1,
  DATA_START_ROW: 2,
  
  // 同期設定
  SYNC_INTERVAL_MINUTES: 10,
  LOG_SHEET_NAME: 'SyncLog',
  
  // 競合解決設定
  CONFLICT_RESOLUTION: {
    // 'NOTION_PRIORITY': 常にNotion優先（Notionでの作業が多い場合）
    // 'SHEET_PRIORITY': 常にスプレッドシート優先（スプレッドシートでの作業が多い場合）
    // 'SMART_PRIORITY': データの種類に応じて自動判定
    // 'USER_PROMPT': 競合時にユーザーに確認（手動実行時のみ）
    MODE: 'NOTION_PRIORITY',
    GRACE_PERIOD_MINUTES: 1
  }
};

// フィールドマッピング（スプレッドシート列 → Notionプロパティ）
const FIELD_MAPPING = {
  'A': 'No',
  'B': 'クライアント名',
  'C': 'タスク名/案件名', 
  'D': 'カテゴリ',
  'E': '依頼日',
  'F': '期限日',
  'G': '優先度',
  'H': '進捗状況',
  'I': '進捗',
  'J': '備考/コメント'
};

/**
 * メイン同期関数
 */
function syncNotionAndSheets() {
  try {
    logMessage('INFO', '同期開始');
    
    // NotionデータベースIDが設定されているかチェック
    if (!CONFIG.NOTION_DATABASE_ID) {
      throw new Error('NOTION_DATABASE_IDが設定されていません');
    }
    
    // スプレッドシートとNotionのデータを取得
    const sheetData = getSheetData();
    const notionData = getNotionData();
    
    // 双方向同期実行
    const syncResult = performBidirectionalSync(sheetData, notionData);
    
    logMessage('INFO', `同期完了: スプレッドシート更新${syncResult.sheetUpdates}件, Notion更新${syncResult.notionUpdates}件`);
    
  } catch (error) {
    logMessage('ERROR', `同期エラー: ${error.message}`);
    throw error;
  }
}

/**
 * スプレッドシートデータ取得
 */
function getSheetData() {
  const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
  const lastRow = sheet.getLastRow();
  
  if (lastRow < CONFIG.DATA_START_ROW) {
    return [];
  }
  
  const range = sheet.getRange(CONFIG.DATA_START_ROW, 1, lastRow - CONFIG.DATA_START_ROW + 1, 10);
  const values = range.getValues();
  
  return values.map((row, index) => {
    // 進捗値の処理：統一フォーマットに変換
    let progressValue = row[8] || 0;
    if (typeof progressValue === 'number') {
      // Notionの形式（0.9 = 90%）をそのまま保持
      progressValue = progressValue;
    } else if (typeof progressValue === 'string') {
      // 文字列の場合（"90%" → 0.9）
      const numValue = parseFloat(progressValue.replace('%', '')) || 0;
      progressValue = numValue > 1 ? numValue / 100 : numValue; // 90 → 0.9, 0.9 → 0.9
    }
    
    return {
      rowNumber: CONFIG.DATA_START_ROW + index,
      no: row[0] || '',
      クライアント名: row[1] || '',
      'タスク名/案件名': row[2] || '',
      カテゴリ: row[3] || '',
      依頼日: row[4] || '',
      期限日: row[5] || '',
      優先度: row[6] || '',
      進捗状況: row[7] || '',
      進捗: progressValue,
      '備考/コメント': row[9] || '',
      lastModified: getSheetRowModifiedTime(CONFIG.DATA_START_ROW + index) // 実際の更新時刻を取得
    };
  }).filter(item => item.クライアント名 || item['タスク名/案件名']); // 空行を除外
}

/**
 * スプレッドシート行の疑似更新時刻を取得
 * Google Sheetsでは行単位の更新時刻が取得できないため、
 * 実用的な代替手法を使用
 */
function getSheetRowModifiedTime(rowNumber) {
  try {
    // スプレッドシート全体の最終更新時刻を取得
    const lastUpdated = DriveApp.getFileById(CONFIG.SPREADSHEET_ID).getLastUpdated();
    
    // 実用的な判定: スプレッドシート全体の更新時刻から少し古い時刻を返す
    // これによりNotionの更新が優先されやすくなる
    return new Date(lastUpdated.getTime() - (10 * 60 * 1000)); // 10分前の時刻
    
  } catch (error) {
    logMessage('ERROR', `行更新時刻取得エラー (行${rowNumber}): ${error.message}`);
    // エラー時は古い時刻を返してNotion優先にする
    return new Date('2020-01-01');
  }
}

/**
 * Notionデータ取得
 */
function getNotionData() {
  const url = `https://api.notion.com/v1/databases/${CONFIG.NOTION_DATABASE_ID}/query`;
  
  const options = {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.NOTION_TOKEN}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    payload: JSON.stringify({
      sorts: [
        {
          property: 'No',
          direction: 'ascending'
        }
      ]
    })
  };
  
  try {
    const response = UrlFetchApp.fetch(url, options);
    const data = JSON.parse(response.getContentText());
    
    if (data.results) {
      return data.results.map(page => ({
        pageId: page.id,
        no: page.properties.No?.number || '',
        クライアント名: page.properties.クライアント名?.title?.[0]?.plain_text || '',
        'タスク名/案件名': page.properties['タスク名/案件名']?.rich_text?.[0]?.plain_text || '',
        カテゴリ: page.properties.カテゴリ?.select?.name || '',
        依頼日: page.properties.依頼日?.date?.start || '',
        期限日: page.properties.期限日?.date?.start || '',
        優先度: page.properties.優先度?.select?.name || '',
        進捗状況: page.properties.進捗状況?.select?.name || '',
        進捗: page.properties.進捗?.number || 0, // Notionの値をそのまま使用（0.9 = 90%）
        '備考/コメント': page.properties['備考/コメント']?.rich_text?.[0]?.plain_text || '',
        lastModified: new Date(page.last_edited_time),
        スプレッドシート行番号: page.properties.スプレッドシート行番号?.number || null
      }));
    }
    
    return [];
    
  } catch (error) {
    logMessage('ERROR', `Notionデータ取得エラー: ${error.message}`);
    return [];
  }
}

/**
 * 双方向同期実行
 */
function performBidirectionalSync(sheetData, notionData) {
  let sheetUpdates = 0;
  let notionUpdates = 0;
  
  // 使用済みNotionページを追跡
  const usedNotionPages = new Set();
  
  // スプレッドシートの各行について処理
  for (const sheetRow of sheetData) {
    // 対応するNotionページを検索（優先順位付き）
    let matchingNotionPage = null;
    
    // 1. スプレッドシート行番号での完全一致（最優先）
    if (!matchingNotionPage) {
      matchingNotionPage = notionData.find(notion => 
        notion.スプレッドシート行番号 === sheetRow.rowNumber && !usedNotionPages.has(notion.pageId)
      );
    }
    
    // 2. No（番号）での一致
    if (!matchingNotionPage && sheetRow.no) {
      matchingNotionPage = notionData.find(notion => 
        notion.no && notion.no === sheetRow.no && !usedNotionPages.has(notion.pageId)
      );
    }
    
    // 3. クライアント名＋タスク名での一致
    if (!matchingNotionPage) {
      matchingNotionPage = notionData.find(notion => 
        notion.クライアント名 === sheetRow.クライアント名 && 
        notion['タスク名/案件名'] === sheetRow['タスク名/案件名'] && 
        !usedNotionPages.has(notion.pageId)
      );
    }
    
    // マッチしたページを使用済みとして記録
    if (matchingNotionPage) {
      usedNotionPages.add(matchingNotionPage.pageId);
    }
    
    if (matchingNotionPage) {
      // 既存データの更新判定
      if (needsUpdate(sheetRow, matchingNotionPage)) {
        // 競合解決ロジック
        const resolution = resolveConflict(sheetRow, matchingNotionPage);
        
        if (resolution.action === 'UPDATE_NOTION') {
          logMessage('INFO', `${resolution.reason}: ${sheetRow.クライアント名} - スプレッドシート→Notion`);
          updateNotionPage(matchingNotionPage.pageId, sheetRow);
          notionUpdates++;
        } else if (resolution.action === 'UPDATE_SHEET') {
          logMessage('INFO', `${resolution.reason}: ${sheetRow.クライアント名} - Notion→スプレッドシート`);
          updateSheetRow(sheetRow.rowNumber, matchingNotionPage);
          sheetUpdates++;
        }
      }
    } else {
      // スプレッドシートに新規データ → Notionに追加
      createNotionPage(sheetRow);
      notionUpdates++;
    }
  }
  
  // Notionにのみ存在するデータをスプレッドシートに追加
  for (const notionPage of notionData) {
    if (!notionPage.スプレッドシート行番号 && !usedNotionPages.has(notionPage.pageId)) {
      const newRowNumber = addSheetRow(notionPage);
      updateNotionPageRowNumber(notionPage.pageId, newRowNumber);
      sheetUpdates++;
      notionUpdates++;
    }
  }
  
  return { sheetUpdates, notionUpdates };
}

/**
 * 更新が必要かチェック
 */
function needsUpdate(sheetData, notionData) {
  const fieldsToCheck = ['クライアント名', 'タスク名/案件名', 'カテゴリ', '依頼日', '期限日', '優先度', '進捗状況', '進捗', '備考/コメント'];
  
  for (const field of fieldsToCheck) {
    if (String(sheetData[field]) !== String(notionData[field])) {
      return true;
    }
  }
  return false;
}

/**
 * 競合解決ロジック
 */
function resolveConflict(sheetRow, notionPage) {
  const timeDiff = Math.abs(sheetRow.lastModified - notionPage.lastModified);
  const gracePeriod = CONFIG.CONFLICT_RESOLUTION.GRACE_PERIOD_MINUTES * 60 * 1000; // ミリ秒に変換
  
  switch (CONFIG.CONFLICT_RESOLUTION.MODE) {
    case 'NOTION_PRIORITY':
      // 常にNotion優先
      return {
        action: 'UPDATE_SHEET',
        reason: `Notion優先モード - Notion (${notionPage.lastModified.toLocaleString()}) → スプレッドシート`
      };
      
    case 'SHEET_PRIORITY':
      // 常にスプレッドシート優先
      return {
        action: 'UPDATE_NOTION',
        reason: `スプレッドシート優先モード - スプレッドシート (${sheetRow.lastModified.toLocaleString()}) → Notion`
      };
      
    case 'SMART_PRIORITY':
      // データの種類に応じて自動判定
      // 進捗や状況の変更はNotionを優先、基本情報の変更はスプレッドシートを優先
      const notionFields = ['進捗状況', '進捗', '備考/コメント'];
      const sheetFields = ['クライアント名', 'タスク名/案件名', 'カテゴリ', '依頼日', '期限日', '優先度'];
      
      // どのフィールドが変更されているかをチェック
      const fieldsToCheck = ['クライアント名', 'タスク名/案件名', 'カテゴリ', '依頼日', '期限日', '優先度', '進捗状況', '進捗', '備考/コメント'];
      const changedFields = fieldsToCheck.filter(field => String(sheetRow[field]) !== String(notionPage[field]));
      
      const hasNotionChanges = changedFields.some(field => notionFields.includes(field));
      const hasSheetChanges = changedFields.some(field => sheetFields.includes(field));
      
      if (hasNotionChanges && !hasSheetChanges) {
        return {
          action: 'UPDATE_SHEET',
          reason: `スマート判定: 進捗・状況変更のためNotion優先 (変更: ${changedFields.join(', ')})`
        };
      } else if (hasSheetChanges && !hasNotionChanges) {
        return {
          action: 'UPDATE_NOTION',
          reason: `スマート判定: 基本情報変更のためスプレッドシート優先 (変更: ${changedFields.join(', ')})`
        };
      } else {
        // 両方に変更がある場合は時刻で判定
        return {
          action: notionPage.lastModified > sheetRow.lastModified ? 'UPDATE_SHEET' : 'UPDATE_NOTION',
          reason: `スマート判定: 複数変更のため時刻優先 (Notion: ${notionPage.lastModified.toLocaleString()}, Sheet: ${sheetRow.lastModified.toLocaleString()})`
        };
      }
      
    case 'TIME_BASED':
    default:
      // 最終更新時刻優先（改良版）
      if (notionPage.lastModified > sheetRow.lastModified) {
        return {
          action: 'UPDATE_SHEET',
          reason: `最終更新時刻優先 (Notion: ${notionPage.lastModified.toLocaleString()} > スプレッドシート: ${sheetRow.lastModified.toLocaleString()})`
        };
      } else {
        return {
          action: 'UPDATE_NOTION',
          reason: `最終更新時刻優先 (スプレッドシート: ${sheetRow.lastModified.toLocaleString()} > Notion: ${notionPage.lastModified.toLocaleString()})`
        };
      }
  }
}

/**
 * Notionページ更新
 */
function updateNotionPage(pageId, sheetData) {
  const url = `https://api.notion.com/v1/pages/${pageId}`;
  
  const properties = {
    'No': { number: Number(sheetData.no) || null },
    'クライアント名': { 
      title: [{ text: { content: String(sheetData.クライアント名) } }] 
    },
    'タスク名/案件名': { 
      rich_text: [{ text: { content: String(sheetData['タスク名/案件名']) } }] 
    },
    'カテゴリ': sheetData.カテゴリ ? { select: { name: String(sheetData.カテゴリ) } } : { select: null },
    '依頼日': sheetData.依頼日 ? { date: { start: formatDateForNotion(sheetData.依頼日) } } : { date: null },
    '期限日': sheetData.期限日 ? { date: { start: formatDateForNotion(sheetData.期限日) } } : { date: null },
    '優先度': sheetData.優先度 ? { select: { name: String(sheetData.優先度) } } : { select: null },
    '進捗状況': sheetData.進捗状況 ? { select: { name: String(sheetData.進捗状況) } } : { select: null },
    '進捗': { number: (Number(sheetData.進捗) || 0) / 100 },
    '備考/コメント': { 
      rich_text: [{ text: { content: String(sheetData['備考/コメント']) } }] 
    },
    'スプレッドシート行番号': { number: sheetData.rowNumber }
  };
  
  const options = {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${CONFIG.NOTION_TOKEN}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    payload: JSON.stringify({ properties })
  };
  
  try {
    const response = UrlFetchApp.fetch(url, options);
    const responseCode = response.getResponseCode();
    const responseText = response.getContentText();
    
    if (responseCode >= 200 && responseCode < 300) {
      logMessage('INFO', `Notionページ更新成功: ${sheetData.クライアント名} - ${sheetData['タスク名/案件名']}`);
    } else {
      logMessage('ERROR', `Notionページ更新失敗 (${responseCode}): ${responseText}`);
      console.error('更新データ:', JSON.stringify({ properties }, null, 2));
    }
  } catch (error) {
    logMessage('ERROR', `Notionページ更新エラー: ${error.message}`);
  }
}

/**
 * スプレッドシート行更新
 */
function updateSheetRow(rowNumber, notionData) {
  const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
  
  const values = [
    notionData.no,
    notionData.クライアント名,
    notionData['タスク名/案件名'],
    notionData.カテゴリ,
    formatDateForSheet(notionData.依頼日),
    formatDateForSheet(notionData.期限日),
    notionData.優先度,
    notionData.進捗状況,
    notionData.進捗,
    notionData['備考/コメント']
  ];
  
  sheet.getRange(rowNumber, 1, 1, values.length).setValues([values]);
  logMessage('INFO', `スプレッドシート更新: 行${rowNumber} ${notionData.クライアント名}`);
}

/**
 * Notionページ作成
 */
function createNotionPage(sheetData) {
  const url = `https://api.notion.com/v1/pages`;
  
  const properties = {
    'No': { number: Number(sheetData.no) || null },
    'クライアント名': { 
      title: [{ text: { content: String(sheetData.クライアント名) } }] 
    },
    'タスク名/案件名': { 
      rich_text: [{ text: { content: String(sheetData['タスク名/案件名']) } }] 
    },
    'カテゴリ': sheetData.カテゴリ ? { select: { name: String(sheetData.カテゴリ) } } : { select: null },
    '依頼日': sheetData.依頼日 ? { date: { start: formatDateForNotion(sheetData.依頼日) } } : { date: null },
    '期限日': sheetData.期限日 ? { date: { start: formatDateForNotion(sheetData.期限日) } } : { date: null },
    '優先度': sheetData.優先度 ? { select: { name: String(sheetData.優先度) } } : { select: null },
    '進捗状況': sheetData.進捗状況 ? { select: { name: String(sheetData.進捗状況) } } : { select: null },
    '進捗': { number: (Number(sheetData.進捗) || 0) / 100 },
    '備考/コメント': { 
      rich_text: [{ text: { content: String(sheetData['備考/コメント']) } }] 
    },
    'スプレッドシート行番号': { number: sheetData.rowNumber }
  };
  
  const payload = {
    parent: { database_id: CONFIG.NOTION_DATABASE_ID },
    properties: properties
  };
  
  const options = {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CONFIG.NOTION_TOKEN}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    payload: JSON.stringify(payload)
  };
  
  try {
    const response = UrlFetchApp.fetch(url, options);
    const responseCode = response.getResponseCode();
    const responseText = response.getContentText();
    
    if (responseCode >= 200 && responseCode < 300) {
      logMessage('INFO', `Notionページ作成成功: ${sheetData.クライアント名} - ${sheetData['タスク名/案件名']}`);
    } else {
      logMessage('ERROR', `Notionページ作成失敗 (${responseCode}): ${responseText}`);
      console.error('作成データ:', JSON.stringify(payload, null, 2));
    }
  } catch (error) {
    logMessage('ERROR', `Notionページ作成エラー: ${error.message}`);
  }
}

/**
 * スプレッドシートに行追加
 */
function addSheetRow(notionData) {
  const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
  const lastRow = sheet.getLastRow();
  const newRowNumber = lastRow + 1;
  
  const values = [
    notionData.no,
    notionData.クライアント名,
    notionData['タスク名/案件名'],
    notionData.カテゴリ,
    formatDateForSheet(notionData.依頼日),
    formatDateForSheet(notionData.期限日),
    notionData.優先度,
    notionData.進捗状況,
    notionData.進捗,
    notionData['備考/コメント']
  ];
  
  sheet.getRange(newRowNumber, 1, 1, values.length).setValues([values]);
  logMessage('INFO', `スプレッドシート行追加: 行${newRowNumber} ${notionData.クライアント名}`);
  
  return newRowNumber;
}

/**
 * Notionページの行番号更新
 */
function updateNotionPageRowNumber(pageId, rowNumber) {
  const url = `https://api.notion.com/v1/pages/${pageId}`;
  
  const options = {
    method: 'PATCH',
    headers: {
      'Authorization': `Bearer ${CONFIG.NOTION_TOKEN}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    payload: JSON.stringify({
      properties: {
        'スプレッドシート行番号': { number: rowNumber }
      }
    })
  };
  
  try {
    UrlFetchApp.fetch(url, options);
  } catch (error) {
    logMessage('ERROR', `Notion行番号更新エラー: ${error.message}`);
  }
}

/**
 * 日付フォーマット（Notion用）
 */
function formatDateForNotion(date) {
  if (!date) return null;
  
  if (date instanceof Date) {
    return date.toISOString().split('T')[0];
  }
  
  // 文字列の場合の処理
  const dateStr = String(date);
  if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
    return dateStr;
  }
  
  // その他のフォーマットの場合は変換を試行
  try {
    const parsedDate = new Date(dateStr);
    if (!isNaN(parsedDate.getTime())) {
      return parsedDate.toISOString().split('T')[0];
    }
  } catch (e) {
    // 変換失敗時はnullを返す
  }
  
  return null;
}

/**
 * 日付フォーマット（スプレッドシート用）
 */
function formatDateForSheet(date) {
  if (!date) return '';
  
  if (typeof date === 'string' && date.match(/^\d{4}-\d{2}-\d{2}$/)) {
    // YYYY-MM-DD形式の場合はそのまま返す
    return date;
  }
  
  try {
    const parsedDate = new Date(date);
    if (!isNaN(parsedDate.getTime())) {
      return parsedDate.toISOString().split('T')[0];
    }
  } catch (e) {
    // 変換失敗時は空文字を返す
  }
  
  return '';
}

/**
 * ログ記録
 */
function logMessage(level, message) {
  console.log(`[${level}] ${new Date().toISOString()}: ${message}`);
  
  try {
    const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
    let logSheet = spreadsheet.getSheetByName(CONFIG.LOG_SHEET_NAME);
    
    // ログシートが存在しない場合は作成
    if (!logSheet) {
      logSheet = spreadsheet.insertSheet(CONFIG.LOG_SHEET_NAME);
      logSheet.getRange(1, 1, 1, 3).setValues([['タイムスタンプ', 'レベル', 'メッセージ']]);
    }
    
    const lastRow = logSheet.getLastRow();
    logSheet.getRange(lastRow + 1, 1, 1, 3).setValues([[
      new Date(),
      level,
      message
    ]]);
    
  } catch (error) {
    console.error('ログ記録エラー:', error.message);
  }
}

/**
 * 定期実行トリガーの設定
 */
function setupTrigger() {
  // 既存のトリガーを削除
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(trigger => {
    if (trigger.getHandlerFunction() === 'syncNotionAndSheets') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  
  // 新しいトリガーを作成（10分間隔）
  ScriptApp.newTrigger('syncNotionAndSheets')
    .timeBased()
    .everyMinutes(CONFIG.SYNC_INTERVAL_MINUTES)
    .create();
    
  logMessage('INFO', `定期実行トリガー設定完了: ${CONFIG.SYNC_INTERVAL_MINUTES}分間隔`);
}

/**
 * トリガー削除
 */
function deleteTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(trigger => {
    if (trigger.getHandlerFunction() === 'syncNotionAndSheets') {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  
  logMessage('INFO', 'トリガー削除完了');
}

/**
 * 手動テスト実行
 */
function testSync() {
  logMessage('INFO', '手動テスト開始');
  syncNotionAndSheets();
}

/**
 * 設定確認
 */
function checkConfig() {
  console.log('=== 設定確認 ===');
  console.log('NOTION_TOKEN:', CONFIG.NOTION_TOKEN ? '設定済み' : '未設定');
  console.log('NOTION_DATABASE_ID:', CONFIG.NOTION_DATABASE_ID ? '設定済み' : '未設定');
  console.log('SPREADSHEET_ID:', CONFIG.SPREADSHEET_ID);
  
  // スプレッドシートアクセステスト
  try {
    const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
    console.log('スプレッドシートアクセス: OK');
    console.log('データ行数:', sheet.getLastRow() - CONFIG.HEADER_ROW);
  } catch (error) {
    console.log('スプレッドシートアクセス: エラー -', error.message);
  }
}

/**
 * デバッグ用：データ比較詳細表示
 */
function debugDataComparison() {
  try {
    console.log('=== データ比較デバッグ ===');
    
    const sheetData = getSheetData();
    const notionData = getNotionData();
    
    console.log('スプレッドシートデータ数:', sheetData.length);
    console.log('Notionデータ数:', notionData.length);
    
    // 最初の数件のデータを詳細表示
    for (let i = 0; i < Math.min(3, sheetData.length); i++) {
      const sheet = sheetData[i];
      console.log(`\n--- 行${sheet.rowNumber} ---`);
      console.log('スプレッドシート:', {
        クライアント名: sheet.クライアント名,
        'タスク名/案件名': sheet['タスク名/案件名'],
        進捗: sheet.進捗
      });
      
      // 対応するNotionデータを検索
      const notion = notionData.find(n => 
        n.スプレッドシート行番号 === sheet.rowNumber ||
        (n.no && n.no === sheet.no) ||
        (n.クライアント名 === sheet.クライアント名 && n['タスク名/案件名'] === sheet['タスク名/案件名'])
      );
      
      if (notion) {
        console.log('Notion:', {
          クライアント名: notion.クライアント名,
          'タスク名/案件名': notion['タスク名/案件名'],
          進捗: notion.進捗,
          pageId: notion.pageId
        });
        
        console.log('更新必要:', needsUpdate(sheet, notion));
        
        // フィールド別比較
        const fieldsToCheck = ['クライアント名', 'タスク名/案件名', 'カテゴリ', '依頼日', '期限日', '優先度', '進捗状況', '進捗', '備考/コメント'];
        for (const field of fieldsToCheck) {
          if (String(sheet[field]) !== String(notion[field])) {
            console.log(`  差分 ${field}: "${sheet[field]}" → "${notion[field]}"`);
          }
        }
      } else {
        console.log('Notion: マッチするデータなし');
      }
    }
    
  } catch (error) {
    console.error('デバッグエラー:', error.message);
  }
}

/**
 * 単一ページ更新テスト（スプレッドシート → Notion）
 */
function testSinglePageUpdate() {
  try {
    console.log('=== 単一ページ更新テスト（スプレッドシート → Notion）===');
    
    const sheetData = getSheetData();
    const notionData = getNotionData();
    
    if (sheetData.length === 0 || notionData.length === 0) {
      console.log('テスト用データが不足しています');
      return;
    }
    
    // 最初のデータでテスト
    const testSheet = sheetData[0];
    const testNotion = notionData.find(n => 
      n.スプレッドシート行番号 === testSheet.rowNumber ||
      (n.クライアント名 === testSheet.クライアント名 && n['タスク名/案件名'] === testSheet['タスク名/案件名'])
    );
    
    if (!testNotion) {
      console.log('テスト用のマッチングデータが見つかりません');
      return;
    }
    
    console.log('テスト対象:', testSheet.クライアント名, '-', testSheet['タスク名/案件名']);
    console.log('NotionページID:', testNotion.pageId);
    console.log('スプレッドシート進捗:', testSheet.進捗, '% → Notion:', (testSheet.進捗 / 100));
    
    updateNotionPage(testNotion.pageId, testSheet);
    
  } catch (error) {
    console.error('単一ページ更新テストエラー:', error.message);
  }
}

/**
 * Notion→スプレッドシート更新テスト
 */
function testNotionToSheetUpdate() {
  try {
    console.log('=== Notion → スプレッドシート更新テスト ===');
    
    const sheetData = getSheetData();
    const notionData = getNotionData();
    
    if (sheetData.length === 0 || notionData.length === 0) {
      console.log('テスト用データが不足しています');
      return;
    }
    
    // 最初のデータでテスト
    const testSheet = sheetData[0];
    const testNotion = notionData.find(n => 
      n.スプレッドシート行番号 === testSheet.rowNumber ||
      (n.クライアント名 === testSheet.クライアント名 && n['タスク名/案件名'] === testSheet['タスク名/案件名'])
    );
    
    if (!testNotion) {
      console.log('テスト用のマッチングデータが見つかりません');
      return;
    }
    
    console.log('テスト対象:', testNotion.クライアント名, '-', testNotion['タスク名/案件名']);
    console.log('スプレッドシート行番号:', testSheet.rowNumber);
    console.log('Notion進捗:', testNotion.進捗, '% → スプレッドシート用:', testNotion.進捗);
    
    // 更新前の値を表示
    console.log('\n=== 更新前の値 ===');
    console.log('スプレッドシート:', {
      クライアント名: testSheet.クライアント名,
      進捗状況: testSheet.進捗状況,
      進捗: testSheet.進捗
    });
    console.log('Notion:', {
      クライアント名: testNotion.クライアント名,
      進捗状況: testNotion.進捗状況,
      進捗: testNotion.進捗
    });
    
    updateSheetRow(testSheet.rowNumber, testNotion);
    
    console.log('\n✅ 更新完了！スプレッドシートを確認してください。');
    
  } catch (error) {
    console.error('Notion→スプレッドシート更新テストエラー:', error.message);
  }
}

/**
 * 双方向同期の完全テスト
 */
function testBidirectionalSync() {
  try {
    console.log('=== 双方向同期完全テスト ===');
    
    console.log('Step 1: 現在のデータ状況確認');
    debugDataComparison();
    
    console.log('\nStep 2: 完全同期実行');
    syncNotionAndSheets();
    
    console.log('\nStep 3: 同期後のデータ確認');
    Utilities.sleep(2000); // 2秒待機
    debugDataComparison();
    
    console.log('\n✅ 双方向同期テスト完了！');
    
  } catch (error) {
    console.error('双方向同期テストエラー:', error.message);
  }
}

/**
 * 進捗値のデバッグ
 */
function debugProgressValues() {
  try {
    console.log('=== 進捗値デバッグ ===');
    
    const sheetData = getSheetData();
    const notionData = getNotionData();
    
    console.log('スプレッドシートの進捗値:');
    sheetData.slice(0, 3).forEach((item, index) => {
      console.log(`行${item.rowNumber}: ${item.クライアント名} = ${item.進捗} (型: ${typeof item.進捗})`);
    });
    
    console.log('\nNotionの進捗値:');
    notionData.slice(0, 3).forEach((item, index) => {
      console.log(`${item.クライアント名} = ${item.進捗} (型: ${typeof item.進捗})`);
    });
    
    // スプレッドシートの生データも確認
    console.log('\nスプレッドシートの生データ:');
    const sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(CONFIG.SHEET_NAME);
    const rawValues = sheet.getRange(2, 9, 3, 1).getValues(); // I列（進捗列）
    rawValues.forEach((value, index) => {
      console.log(`行${index + 2}: ${value[0]} (型: ${typeof value[0]})`);
    });
    
  } catch (error) {
    console.error('進捗値デバッグエラー:', error.message);
  }
}
