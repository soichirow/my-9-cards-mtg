/**
 * 私を作ったマジック9枚 — シェアログ記録用 Google Apps Script
 *
 * 【使い方】
 * 1. Google スプレッドシートを新規作成
 * 2. 拡張機能 → Apps Script を開く
 * 3. このコードを Code.gs に貼り付け
 * 4. デプロイ → 新しいデプロイ → ウェブアプリ
 *    - 実行するユーザー: 自分
 *    - アクセスできるユーザー: 全員
 * 5. デプロイ URL を app.js の GAS_ENDPOINT にセット
 */

function sanitizeCell_(value, maxLen) {
  var str = String(value == null ? "" : value).trim().slice(0, maxLen || 200);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);

    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("ログ");
    if (!sheet) {
      sheet = SpreadsheetApp.getActiveSpreadsheet().insertSheet("ログ");
    }

    // ヘッダーがなければ作成
    if (sheet.getLastRow() === 0) {
      var header = ["日時", "言語", "プラットフォーム", "URL", "カード名"];
      for (var h = 1; h <= 9; h++) header.push("カード" + h);
      sheet.appendRow(header);
    }

    var timestamp = Utilities.formatDate(new Date(), "Asia/Tokyo", "yyyy-MM-dd HH:mm:ss");
    var lang = sanitizeCell_(data.lang || "unknown", 32);
    var platform = sanitizeCell_(data.platform || "unknown", 32);
    var rawUrl = typeof data.url === "string" && /^https?:\/\//i.test(data.url) ? data.url : "";
    var url = sanitizeCell_(rawUrl, 500);
    var rawCards = Array.isArray(data.cards) ? data.cards.slice(0, 9) : [];
    var cards = rawCards.map(function (c) { return sanitizeCell_(c, 120); });
    var cardsSummary = sanitizeCell_(cards.join(", "), 1200);

    var row = [timestamp, lang, platform, url, cardsSummary];
    for (var i = 0; i < 9; i++) {
      row.push(cards[i] || "");
    }

    sheet.appendRow(row);

    return ContentService.createTextOutput(JSON.stringify({ status: "ok" }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: "error", message: "invalid request" }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput("Share logger is running.")
    .setMimeType(ContentService.MimeType.TEXT);
}
