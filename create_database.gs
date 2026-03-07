/**
 * Notionデータベース自動作成スクリプト
 * 作成者: 赤井大気
 * 作成日: 2025年9月17日
 */

// 設定情報
const CREATE_CONFIG = {
  NOTION_TOKEN: SECRETS.NOTION_TOKEN,
  PARENT_PAGE_ID: SECRETS.PARENT_PAGE_ID, // NotionページID
  DATABASE_TITLE: 'タスク管理'
};

/**
 * タスク管理データベースを作成
 */
function createTaskDatabase() {
  const url = 'https://api.notion.com/v1/databases';
  
  const databaseSchema = {
    parent: {
      type: 'page_id',
      page_id: CREATE_CONFIG.PARENT_PAGE_ID
    },
    title: [
      {
        type: 'text',
        text: {
          content: CREATE_CONFIG.DATABASE_TITLE
        }
      }
    ],
    properties: {
      'No': {
        type: 'number',
        number: {
          format: 'number'
        }
      },
      'クライアント名': {
        type: 'title',
        title: {}
      },
      'タスク名/案件名': {
        type: 'rich_text',
        rich_text: {}
      },
      'カテゴリ': {
        type: 'select',
        select: {
          options: [
            {
              name: '資料作成',
              color: 'blue'
            },
            {
              name: 'リサーチ',
              color: 'green'
            },
            {
              name: 'データ整理',
              color: 'yellow'
            },
            {
              name: 'デザイン',
              color: 'red'
            }
          ]
        }
      },
      '依頼日': {
        type: 'date',
        date: {}
      },
      '期限日': {
        type: 'date',
        date: {}
      },
      '優先度': {
        type: 'select',
        select: {
          options: [
            {
              name: '高',
              color: 'red'
            },
            {
              name: '中',
              color: 'yellow'
            },
            {
              name: '低',
              color: 'gray'
            },
            {
              name: '1番',
              color: 'orange'
            },
            {
              name: '2番',
              color: 'pink'
            }
          ]
        }
      },
      '進捗状況': {
        type: 'select',
        select: {
          options: [
            {
              name: '進行中',
              color: 'green'
            },
            {
              name: '追加情報待ち',
              color: 'yellow'
            },
            {
              name: '確認待ち',
              color: 'orange'
            },
            {
              name: '指示待ち',
              color: 'purple'
            },
            {
              name: '未着手',
              color: 'blue'
            }
          ]
        }
      },
      '進捗': {
        type: 'number',
        number: {
          format: 'percent'
        }
      },
      '備考/コメント': {
        type: 'rich_text',
        rich_text: {}
      },
      '最終更新': {
        type: 'last_edited_time',
        last_edited_time: {}
      },
      'スプレッドシート行番号': {
        type: 'number',
        number: {
          format: 'number'
        }
      }
    }
  };
  
  const options = {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CREATE_CONFIG.NOTION_TOKEN}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    payload: JSON.stringify(databaseSchema)
  };
  
  try {
    console.log('データベース作成中...');
    const response = UrlFetchApp.fetch(url, options);
    const responseData = JSON.parse(response.getContentText());
    
    if (response.getResponseCode() === 200) {
      console.log('✅ データベース作成成功！');
      console.log('データベースID:', responseData.id);
      console.log('データベースURL:', responseData.url);
      
      // main.gsファイルに設定するためのコードを生成
      console.log('\n=== main.gsに設定するコード ===');
      console.log(`NOTION_DATABASE_ID: '${responseData.id}',`);
      
      return {
        success: true,
        databaseId: responseData.id,
        databaseUrl: responseData.url,
        message: 'データベースが正常に作成されました'
      };
      
    } else {
      console.error('❌ データベース作成失敗');
      console.error('ステータスコード:', response.getResponseCode());
      console.error('エラー詳細:', responseData);
      
      return {
        success: false,
        error: responseData,
        message: 'データベース作成に失敗しました'
      };
    }
    
  } catch (error) {
    console.error('❌ API呼び出しエラー:', error.message);
    return {
      success: false,
      error: error.message,
      message: 'API呼び出しでエラーが発生しました'
    };
  }
}

/**
 * 既存データをNotionデータベースに移行
 */
function migrateExistingData(databaseId) {
  if (!databaseId) {
    console.error('データベースIDが指定されていません');
    return;
  }
  
  console.log('既存データの移行を開始...');
  
  // スプレッドシートからデータを取得
  const spreadsheetId = SECRETS.SPREADSHEET_ID;
  const sheet = SpreadsheetApp.openById(spreadsheetId).getSheetByName('シート1');
  const lastRow = sheet.getLastRow();
  
  if (lastRow < 2) {
    console.log('移行するデータがありません');
    return;
  }
  
  const dataRange = sheet.getRange(2, 1, lastRow - 1, 10);
  const values = dataRange.getValues();
  
  let successCount = 0;
  let errorCount = 0;
  
  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    
    // 空行をスキップ
    if (!row[1] && !row[2]) continue;
    
    const pageData = {
      parent: { database_id: databaseId },
      properties: {
        'No': { number: Number(row[0]) || null },
        'クライアント名': { 
          title: [{ text: { content: String(row[1] || '') } }] 
        },
        'タスク名/案件名': { 
          rich_text: [{ text: { content: String(row[2] || '') } }] 
        },
        'カテゴリ': row[3] ? { select: { name: String(row[3]) } } : { select: null },
        '依頼日': row[4] ? { date: { start: formatDateForNotion(row[4]) } } : { date: null },
        '期限日': row[5] ? { date: { start: formatDateForNotion(row[5]) } } : { date: null },
        '優先度': row[6] ? { select: { name: String(row[6]) } } : { select: null },
        '進捗状況': row[7] ? { select: { name: String(row[7]) } } : { select: null },
        '進捗': { number: (Number(row[8]) || 0) / 100 }, // パーセント形式に変換
        '備考/コメント': { 
          rich_text: [{ text: { content: String(row[9] || '') } }] 
        },
        'スプレッドシート行番号': { number: i + 2 } // 実際の行番号
      }
    };
    
    try {
      const result = createNotionPage(databaseId, pageData);
      if (result.success) {
        successCount++;
        console.log(`✅ 行${i + 2}: ${row[1]} - ${row[2]}`);
      } else {
        errorCount++;
        console.error(`❌ 行${i + 2}: ${result.error}`);
      }
      
      // APIレート制限対策（3req/sec）
      Utilities.sleep(350);
      
    } catch (error) {
      errorCount++;
      console.error(`❌ 行${i + 2}でエラー:`, error.message);
    }
  }
  
  console.log(`\n=== 移行結果 ===`);
  console.log(`成功: ${successCount}件`);
  console.log(`エラー: ${errorCount}件`);
  console.log(`合計: ${successCount + errorCount}件`);
}

/**
 * Notionページ作成（移行用）
 */
function createNotionPage(databaseId, pageData) {
  const url = 'https://api.notion.com/v1/pages';
  
  const options = {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${CREATE_CONFIG.NOTION_TOKEN}`,
      'Content-Type': 'application/json',
      'Notion-Version': '2022-06-28'
    },
    payload: JSON.stringify(pageData)
  };
  
  try {
    const response = UrlFetchApp.fetch(url, options);
    const responseData = JSON.parse(response.getContentText());
    
    if (response.getResponseCode() === 200) {
      return { success: true, pageId: responseData.id };
    } else {
      return { success: false, error: responseData };
    }
    
  } catch (error) {
    return { success: false, error: error.message };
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
 * ワンクリック実行：データベース作成 + データ移行
 */
function setupCompleteNotionDatabase() {
  console.log('🚀 Notionデータベースの完全セットアップを開始します...\n');
  
  // Step 1: データベース作成
  console.log('Step 1: データベース作成');
  const createResult = createTaskDatabase();
  
  if (!createResult.success) {
    console.error('データベース作成に失敗したため、処理を中断します');
    return createResult;
  }
  
  console.log(`データベースID: ${createResult.databaseId}`);
  console.log(`データベースURL: ${createResult.databaseUrl}\n`);
  
  // Step 2: 既存データの移行
  console.log('Step 2: 既存データの移行');
  migrateExistingData(createResult.databaseId);
  
  console.log('\n🎉 セットアップ完了！');
  console.log('\n=== 次の手順 ===');
  console.log('1. main.gsファイルを開く');
  console.log(`2. 17行目のNOTION_DATABASE_IDを以下に変更:`);
  console.log(`   NOTION_DATABASE_ID: '${createResult.databaseId}',`);
  console.log('3. testSync()を実行して動作確認');
  console.log('4. setupTrigger()で自動同期開始');
  
  return {
    success: true,
    databaseId: createResult.databaseId,
    databaseUrl: createResult.databaseUrl,
    message: 'データベース作成とデータ移行が完了しました'
  };
}

/**
 * 設定確認
 */
function checkCreateConfig() {
  console.log('=== 作成設定確認 ===');
  console.log('NOTION_TOKEN:', CREATE_CONFIG.NOTION_TOKEN ? '設定済み' : '未設定');
  console.log('PARENT_PAGE_ID:', CREATE_CONFIG.PARENT_PAGE_ID);
  console.log('DATABASE_TITLE:', CREATE_CONFIG.DATABASE_TITLE);
  
  // 親ページの存在確認（簡易）
  console.log('親ページURL: https://www.notion.so/' + CREATE_CONFIG.PARENT_PAGE_ID);
}
