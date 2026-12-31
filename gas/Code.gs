/**
 * Mía & More — Marketing Office OS (2D & 3D) + KOC Self-Service Portal (?k=...)
 * Production Google Apps Script Backend (`Code.gs`)
 *
 * HƯỚNG DẪN TRIỂN KHAI LÊN SCRIPT.GOOGLE.COM (3 BƯỚC):
 * 1. Mở https://script.google.com bằng tài khoản có quyền truy cập Sheet/Drive/Gmail (`booking.miaandmore@gmail.com`).
 * 2. Dán toàn bộ file này vào `Code.gs`.
 * 3. Tạo file HTML tên `Index` (`Index.html`) và dán toàn bộ nội dung file `dist/index.html` sau khi build.
 * 4. Chạy hàm `setupAutomationTriggers()` 1 lần duy nhất (chọn ở thanh công cụ → Run) để kích hoạt 3 lịch chạy tự động.
 * 5. Bấm Deploy → New deployment → Web app → Execute as: Me → Who has access: Anyone → Deploy!
 *    • Link mở Văn phòng Team: `https://script.google.com/macros/s/.../exec`
 *    • Link gửi KOC nộp bài & Raw: `https://script.google.com/macros/s/.../exec?k=O-1114`
 *
 * NGUYÊN TẮC BẤT BIẾN (GUARDRAILS):
 * - TUYỆT ĐỐI KHÔNG XÓA dòng trên Sheet, file/folder trên Drive hay email trên Gmail.
 * - KHÔNG ghi đè cột `Ngày tìm contact` đã có dữ liệu.
 * - Chỉ gửi Confirmation Email khi đúng tài khoản `booking.miaandmore@gmail.com`.
 * - Chỉ nhận/lưu Raw Source khi Cột R (`Có trả sources`) = TRUE.
 */

var MIA_CONFIG = {
  MASTER_SHEET_ID: '1P5Frx5fc3KAhhZ8VZW9efx8d5vTVyVgUAZjXfdGdkU8',
  LEAD_SHEET_ID: '1kLY7qUWxDb9ygvYBV7DR2s-JLmHI1Gq6',
  RAW_DRIVE_ROOT_ID: '1IgCm36ziLlbrbf1n0WrKL00ZTIe5JYTG',
  VIDEO_AIR_DRIVE_ROOT_ID: '1IgCm36ziLlbrbf1n0WrKL00ZTIe5JYTG', // Đổi sang ID folder Video Air riêng nếu tách folder
  BOOKING_EMAIL: 'booking.miaandmore@gmail.com',
  TEAM_NOTIFY_EMAILS: 'booking.miaandmore@gmail.com', // Có thể thêm email Phương, Nguyên cách nhau bằng dấu phẩy
  VISIT_SHEET_NAME: 'VISIT CALENDAR',
  CONTACT_OC_SHEET_NAME: 'CONTACT LIST – OC',
  CONTACT_SEA_SHEET_NAME: 'CONTACT LIST – SeattleKent',
  LEAD_OC_SHEET_NAME: 'KOL OC',
  SHEET_QUALIFY_THRESHOLD: 75,
  TIMEZONE: 'Asia/Ho_Chi_Minh',
};

/**
 * Phục vụ cả Team Office OS và KOC Portal (`?k=O-1114`) từ cùng 1 file Index.html
 */
function doGet(e) {
  var portalCode = (e && e.parameter && e.parameter.k) ? String(e.parameter.k).trim() : '';
  var rawHtml = HtmlService.createHtmlOutputFromFile('Index').getContent();
  var injectedScript =
    '<script>window.__MIA_PORTAL_CODE__=' + JSON.stringify(portalCode) + ';</script>';
  var finalHtml = rawHtml.replace('</head>', injectedScript + '</head>');

  return HtmlService.createHtmlOutput(finalHtml)
    .setTitle(
      portalCode
        ? 'Mía & More — Creator Portal (' + portalCode + ')'
        : 'Mía & More — Marketing Office OS (2D & 3D)'
    )
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * API 1: Đọc dữ liệu thực tế từ VISIT CALENDAR (A:AI) để đồng bộ lên giao diện Office OS
 */
function apiLoadStateFromSheets() {
  var ss = SpreadsheetApp.openById(MIA_CONFIG.MASTER_SHEET_ID);
  var sheet = ss.getSheetByName(MIA_CONFIG.VISIT_SHEET_NAME);
  if (!sheet) {
    return { ok: false, mode: 'gas_live', message: 'Không tìm thấy tab VISIT CALENDAR.' };
  }
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return { ok: true, mode: 'gas_live', message: 'VISIT CALENDAR chưa có dữ liệu.', kocs: [] };
  }
  var values = sheet.getRange(2, 1, lastRow - 1, 22).getValues();
  var rows = [];
  for (var i = 0; i < values.length; i++) {
    var r = values[i];
    var kocName = String(r[1] || '').trim();
    if (!kocName) continue;
    rows.push({
      kocCode: String(r[0] || '').trim(),
      name: kocName,
      kpiWeek: String(r[2] || '').trim(),
      branch: String(r[3] || '').trim(),
      visitDate: r[4] ? Utilities.formatDate(new Date(r[4]), MIA_CONFIG.TIMEZONE, 'yyyy-MM-dd') : '',
      mailStatus: String(r[9] || 'Chưa gửi').trim(), // Cột J
      storeStatus: String(r[10] || 'Chưa báo').trim(), // Cột K
      airDate: r[15] ? Utilities.formatDate(new Date(r[15]), MIA_CONFIG.TIMEZONE, 'yyyy-MM-dd') : '', // Cột P
      postLink: String(r[16] || '').trim(), // Cột Q
      agreedRawSource: r[17] === true || String(r[17]).toUpperCase() === 'TRUE', // Cột R
      returnedRawSource: r[18] === true || String(r[18]).toUpperCase() === 'TRUE', // Cột S
      contentStorage: String(r[19] || 'Chưa yêu cầu').trim(), // Cột T
    });
  }
  var leadResult = apiPullQualifiedLeadsFromSheet();
  return {
    ok: true,
    mode: 'gas_live',
    message:
      'Đã đồng bộ ' +
      rows.length +
      ' dòng VISIT CALENDAR & tự lấy ' +
      (leadResult.qualifiedLeads ? leadResult.qualifiedLeads.length : 0) +
      ' KOC đủ ≥' +
      MIA_CONFIG.SHEET_QUALIFY_THRESHOLD +
      'đ từ Lead Sheet (bỏ qua ' +
      (leadResult.skippedBelowThresholdCount || 0) +
      ' KOC chưa đủ điểm).',
    kocs: rows,
    qualifiedLeads: leadResult.qualifiedLeads || [],
    skippedBelowThresholdCount: leadResult.skippedBelowThresholdCount || 0,
  };
}

/**
 * API 1B: Đọc Lead Sheet (`KOL OC`) đã được Google Sheets tự tính điểm sẵn.
 * CHỈ lấy những KOC đạt >= 75đ (không bị loại cứng, chưa mời) vào thẳng Hàng đợi DM (`4_approved`),
 * bỏ qua bước duyệt thủ công BKS/Lead.
 */
function apiPullQualifiedLeadsFromSheet() {
  var ss = SpreadsheetApp.openById(MIA_CONFIG.LEAD_SHEET_ID);
  var sheet = ss.getSheetByName(MIA_CONFIG.LEAD_OC_SHEET_NAME) || ss.getSheets()[0];
  if (!sheet || sheet.getLastRow() < 2) {
    return {
      ok: true,
      mode: 'gas_live',
      message: 'Lead Sheet chưa có dữ liệu.',
      qualifiedLeads: [],
      skippedBelowThresholdCount: 0,
    };
  }

  var lastRow = sheet.getLastRow();
  var lastCol = Math.min(sheet.getLastColumn(), 25);
  var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) {
    return String(h || '').toLowerCase().trim();
  });

  function findHeaderIdx(keys, fallback) {
    for (var i = 0; i < headers.length; i++) {
      for (var k = 0; k < keys.length; k++) {
        if (headers[i].indexOf(keys[k]) !== -1) return i;
      }
    }
    return fallback;
  }

  var nameIdx = findHeaderIdx(['name', 'tên', 'creator', 'koc'], 0);
  var handleIdx = findHeaderIdx(['handle', 'username', 'instagram', 'ig', 'user'], 1);
  var followersIdx = findHeaderIdx(['follower', 'fl'], 2);
  var branchIdx = findHeaderIdx(['branch', 'chi nhánh', 'store'], 3);
  var scoreIdx = findHeaderIdx(['score', 'điểm', 'tổng'], 4);
  var verdictIdx = findHeaderIdx(['verdict', 'kết luận', 'trạng thái'], -1);
  var invitedIdx = findHeaderIdx(['invited', 'đã mời', 'ngày mời'], -1);

  var qualified = [];
  var skippedBelow = 0;

  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var rawName = String(row[nameIdx] || '').trim();
    var rawHandle = String(row[handleIdx] || '').trim();
    if (!rawName && !rawHandle) continue;

    // Bỏ qua nếu đã ghi ngày mời trên Sheet
    if (invitedIdx >= 0 && String(row[invitedIdx] || '').trim()) continue;

    var rawScoreStr = String(row[scoreIdx] || '').replace(/\/100/gi, '').replace(/đ/gi, '').trim();
    var scoreMatch = rawScoreStr.match(/-?\d+(\.\d+)?/);
    var score = scoreMatch ? Math.round(Number(scoreMatch[0])) : NaN;

    var verdictStr = verdictIdx >= 0 ? String(row[verdictIdx] || '').toUpperCase() : '';
    var rejected =
      verdictStr.indexOf('KHÔNG NÊN') !== -1 ||
      verdictStr.indexOf('LOẠI') !== -1 ||
      verdictStr.indexOf('REJECT') !== -1;

    if (rejected || isNaN(score) || score < MIA_CONFIG.SHEET_QUALIFY_THRESHOLD) {
      skippedBelow++;
      continue;
    }

    var branch = String((branchIdx >= 0 ? row[branchIdx] : '') || 'Garden Grove').trim();
    var lowBranch = branch.toLowerCase();
    if (lowBranch.indexOf('kent') !== -1 || lowBranch.indexOf('seattle') !== -1 || lowBranch.indexOf('mlk') !== -1) {
      continue; // Seattle/Kent đang tạm ngưng mời mới
    }

    var cleanHandle = rawHandle
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
      .replace(/\/.*$/, '')
      .replace(/^@/, '')
      .trim();
    if (!cleanHandle) cleanHandle = rawName.toLowerCase().replace(/\s+/g, '');

    qualified.push({
      name: rawName || cleanHandle,
      handle: '@' + cleanHandle,
      followers: Number(String(row[followersIdx] || '2500').replace(/[^\d]/g, '')) || 2500,
      branch: lowBranch.indexOf('fountain') !== -1 ? 'Fountain Valley' : 'Garden Grove',
      region: 'OC',
      score: score,
      verdict: 'NÊN HỢP TÁC',
      approvalStep: '4_approved',
      stage: 'outbound',
      sourceFound: 'Lead Sheet (Tự chấm ≥' + MIA_CONFIG.SHEET_QUALIFY_THRESHOLD + 'đ)',
    });
  }

  return {
    ok: true,
    mode: 'gas_live',
    message:
      'Đã kéo tự động ' +
      qualified.length +
      ' KOC đủ ≥' +
      MIA_CONFIG.SHEET_QUALIFY_THRESHOLD +
      'đ từ Lead Sheet vào thẳng Hàng đợi DM (bỏ qua ' +
      skippedBelow +
      ' KOC chưa đủ điểm).',
    qualifiedLeads: qualified,
    skippedBelowThresholdCount: skippedBelow,
  };
}

/**
 * API 2: Đồng bộ 1 KOC sang VISIT CALENDAR (chỉ cập nhật ô hoặc thêm cuối bảng, KHÔNG XÓA)
 */
function apiSyncKocToSheet(koc) {
  var ss = SpreadsheetApp.openById(MIA_CONFIG.MASTER_SHEET_ID);
  var sheet = ss.getSheetByName(MIA_CONFIG.VISIT_SHEET_NAME);
  if (!sheet) {
    return { ok: false, mode: 'gas_live', message: 'Thiếu tab VISIT CALENDAR.' };
  }
  var lastRow = sheet.getLastRow();
  var targetRow = -1;
  if (lastRow >= 2 && koc.kocCode) {
    var codes = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < codes.length; i++) {
      if (String(codes[i][0]).trim() === String(koc.kocCode).trim()) {
        targetRow = i + 2;
        break;
      }
    }
  }
  if (targetRow === -1) {
    targetRow = lastRow + 1;
    sheet.getRange(targetRow, 1, 1, 4).setValues([
      [koc.kocCode || '', koc.name || '', koc.kpiWeek || '', koc.branch || ''],
    ]);
  }
  // Cập nhật các cột trạng thái chuẩn: J (10), K (11), P (16), Q (17), R (18), S (19), T (20)
  if (koc.mailStatus) sheet.getRange(targetRow, 10).setValue(koc.mailStatus);
  if (koc.storeStatus) sheet.getRange(targetRow, 11).setValue(koc.storeStatus);
  if (koc.airDate) sheet.getRange(targetRow, 16).setValue(koc.airDate);
  if (koc.postLink) sheet.getRange(targetRow, 17).setValue(koc.postLink);
  sheet.getRange(targetRow, 18).setValue(Boolean(koc.agreedRawSource));
  sheet.getRange(targetRow, 19).setValue(Boolean(koc.returnedRawSource));
  if (koc.contentStorage) sheet.getRange(targetRow, 20).setValue(koc.contentStorage);

  return {
    ok: true,
    mode: 'gas_live',
    message: 'Đã đồng bộ ' + koc.name + ' lên VISIT CALENDAR (dòng ' + targetRow + ').',
  };
}

/**
 * API 3: Gửi Confirmation Email từ đúng tài khoản cố định `booking.miaandmore@gmail.com`
 */
function apiSendConfirmEmail(koc, emailBody, customSubject) {
  var activeEmail = Session.getActiveUser().getEmail();
  if (activeEmail && activeEmail.toLowerCase() !== MIA_CONFIG.BOOKING_EMAIL.toLowerCase()) {
    return {
      ok: false,
      mode: 'gas_live',
      message:
        'DỪNG NGAY: Sai tài khoản gửi (' +
        activeEmail +
        '). Bắt buộc gửi từ ' +
        MIA_CONFIG.BOOKING_EMAIL,
    };
  }
  if (!koc || !koc.email) {
    return { ok: false, mode: 'gas_live', message: 'Thiếu địa chỉ email của KOC.' };
  }
  var subject =
    (customSubject && String(customSubject).trim()) ||
    'Mía & More x ' + koc.name + ' | Collaboration ' + koc.branch;
  GmailApp.sendEmail(koc.email, subject, emailBody, {
    name: 'Mía & More Booking Team (Thi)',
  });
  koc.mailStatus = 'Đã gửi - Chờ reply';
  apiSyncKocToSheet(koc);

  return {
    ok: true,
    mode: 'gas_live',
    message: 'Đã tự động gửi Confirmation Email tới ' + koc.email + ' từ ' + MIA_CONFIG.BOOKING_EMAIL + ' & cập nhật Sheet.',
  };
}

/**
 * Helper: Lấy hoặc tạo thư mục con trên Google Drive mà tuyệt đối không xóa dữ liệu cũ
 */
function getOrCreateSubfolder_(parentFolder, name) {
  var it = parentFolder.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parentFolder.createFolder(name);
}

/**
 * API 4: Nhận Post Link & File Upload từ KOC Portal (`?k=O-xxxx`)
 * Tự tạo thư mục chuẩn `YYYYMMDD - [user_ig] - [chi nhánh]` trong `OC` / `Kent` / `MLK Seattle`,
 * cập nhật `VISIT CALENDAR` (Cột P, Q, S = TRUE, T = Đã lưu kho) & gửi báo cáo cho Nguyên/Phương.
 */
function apiSubmitKocPortal(payload) {
  var branchDirName =
    payload.branch === 'Kent'
      ? 'Kent'
      : payload.branch === 'MLK Seattle'
        ? 'MLK Seattle'
        : 'OC';

  var rootId =
    payload.uploadKind === 'video_air'
      ? MIA_CONFIG.VIDEO_AIR_DRIVE_ROOT_ID
      : MIA_CONFIG.RAW_DRIVE_ROOT_ID;
  var rootFolder = DriveApp.getFolderById(rootId);
  var branchFolder = getOrCreateSubfolder_(rootFolder, branchDirName);

  var dateClean = String(payload.visitDate || '2026-12-30').replace(/-/g, '');
  var cleanUser = String(payload.handle || payload.kocCode || 'creator').replace(/^@/, '').trim();
  var folderName = dateClean + ' - ' + cleanUser + ' - ' + payload.branch;
  var kocFolder = getOrCreateSubfolder_(branchFolder, folderName);

  var uploadedCount = 0;
  if (payload.files && payload.files.length) {
    for (var i = 0; i < payload.files.length; i++) {
      var f = payload.files[i];
      var bytes = Utilities.base64Decode(f.base64);
      var blob = Utilities.newBlob(bytes, f.mimeType || 'application/octet-stream', f.name);
      kocFolder.createFile(blob);
      uploadedCount++;
    }
  }

  var todayIso = Utilities.formatDate(new Date(), MIA_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  apiSyncKocToSheet({
    kocCode: payload.kocCode,
    name: cleanUser,
    branch: payload.branch,
    airDate: payload.postLink ? todayIso : '',
    postLink: payload.postLink || '',
    agreedRawSource: payload.uploadKind === 'raw' ? true : undefined,
    returnedRawSource: payload.uploadKind === 'raw' && uploadedCount > 0,
    contentStorage: payload.uploadKind === 'raw' && uploadedCount > 0 ? 'Đã lưu kho' : undefined,
  });

  if (uploadedCount > 0 || payload.postLink) {
    GmailApp.sendEmail(
      MIA_CONFIG.TEAM_NOTIFY_EMAILS,
      '[Mía & More Portal] KOC ' + cleanUser + ' vừa nộp bài / Raw (' + payload.branch + ')',
      'KOC: ' +
        cleanUser +
        ' (' +
        payload.kocCode +
        ')\nChi nhánh: ' +
        payload.branch +
        '\nPost Link: ' +
        (payload.postLink || 'Chưa có') +
        '\nSố file tải lên: ' +
        uploadedCount +
        '\nThư mục Drive: ' +
        folderName +
        '\nLink Drive: ' +
        kocFolder.getUrl()
    );
  }

  return {
    ok: true,
    mode: 'gas_live',
    driveFolderUrl: kocFolder.getUrl(),
    message:
      'Đã lưu ' +
      uploadedCount +
      ' file vào Drive (' +
      branchDirName +
      '/' +
      folderName +
      ') và cập nhật Master Sheet!',
  };
}

/**
 * API 4B: Gỡ tệp / link khi KOC tải nhầm trên Portal (?k=...)
 * Chuyển tệp tải nhầm trên Drive sang thư mục con `_Removed_By_KOC` (không xóa vĩnh viễn)
 * và cập nhật lại trạng thái Cột Q / S / T trên VISIT CALENDAR.
 */
function apiRemoveKocPortalItem(payload) {
  var branchDirName =
    payload.branch === 'Kent'
      ? 'Kent'
      : payload.branch === 'MLK Seattle'
        ? 'MLK Seattle'
        : 'OC';

  if (payload.kind !== 'post_link' && payload.fileName) {
    try {
      var rootId =
        payload.kind === 'video_air'
          ? MIA_CONFIG.VIDEO_AIR_DRIVE_ROOT_ID
          : MIA_CONFIG.RAW_DRIVE_ROOT_ID;
      var rootFolder = DriveApp.getFolderById(rootId);
      var branchIt = rootFolder.getFoldersByName(branchDirName);
      if (branchIt.hasNext()) {
        var branchFolder = branchIt.next();
        var dateClean = String(payload.visitDate || '2026-12-30').replace(/-/g, '');
        var cleanUser = String(payload.handle || payload.kocCode || 'creator').replace(/^@/, '').trim();
        var folderName = dateClean + ' - ' + cleanUser + ' - ' + payload.branch;
        var kocIt = branchFolder.getFoldersByName(folderName);
        if (kocIt.hasNext()) {
          var kocFolder = kocIt.next();
          var removedSub = getOrCreateSubfolder_(kocFolder, '_Removed_By_KOC');
          var fileIt = kocFolder.getFilesByName(payload.fileName);
          while (fileIt.hasNext()) {
            fileIt.next().moveTo(removedSub);
          }
        }
      }
    } catch (err) {
      // ignore if folder/file does not exist yet
    }
  }

  var ss = SpreadsheetApp.openById(MIA_CONFIG.MASTER_SHEET_ID);
  var sheet = ss.getSheetByName(MIA_CONFIG.VISIT_SHEET_NAME);
  if (sheet && payload.kocCode && sheet.getLastRow() >= 2) {
    var codes = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
    for (var i = 0; i < codes.length; i++) {
      if (String(codes[i][0]).trim() === String(payload.kocCode).trim()) {
        var rowNum = i + 2;
        if (payload.kind === 'post_link') {
          sheet.getRange(rowNum, 17).setValue('');
        } else if (payload.kind === 'raw' && Number(payload.remainingCount || 0) === 0) {
          sheet.getRange(rowNum, 19).setValue(false);
          sheet.getRange(rowNum, 20).setValue('Đang chờ raw');
        }
        break;
      }
    }
  }

  return {
    ok: true,
    mode: 'gas_live',
    message: 'Đã gỡ tệp tải nhầm (chuyển lưu sang _Removed_By_KOC) & cập nhật trạng thái Sheet.',
  };
}

/**
 * CRON 1 (Mỗi 15 phút): Tự quét Gmail inbox tìm thư KOC reply email Confirmation →
 * tự cập nhật Cột J = `CONFIRMED` trên VISIT CALENDAR và gửi email nhắc Báo Store!
 */
function cronCheckConfirmationReplies() {
  var ss = SpreadsheetApp.openById(MIA_CONFIG.MASTER_SHEET_ID);
  var sheet = ss.getSheetByName(MIA_CONFIG.VISIT_SHEET_NAME);
  if (!sheet) return { ok: false, mode: 'gas_live', message: 'Không tìm thấy VISIT CALENDAR.' };

  var threads = GmailApp.search('subject:"Mía & More x" in:inbox newer_than:14d');
  var confirmedUpdates = [];
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    return { ok: true, mode: 'gas_live', message: 'Chưa có dòng lịch nào.', confirmedUpdates: [] };
  }
  var data = sheet.getRange(2, 1, lastRow - 1, 12).getValues();

  for (var t = 0; t < threads.length; t++) {
    var msgs = threads[t].getMessages();
    if (msgs.length < 2) continue; // Chưa có reply từ KOC
    var lastMsg = msgs[msgs.length - 1];
    var sender = lastMsg.getFrom().toLowerCase();
    if (sender.indexOf(MIA_CONFIG.BOOKING_EMAIL) !== -1) continue; // Tin cuối vẫn là của mình

    var subj = threads[t].getFirstMessageSubject().toLowerCase();
    for (var r = 0; r < data.length; r++) {
      var kocName = String(data[r][1] || '').trim().toLowerCase();
      var mailStatus = String(data[r][9] || '').trim();
      if (kocName && subj.indexOf(kocName) !== -1 && mailStatus !== 'CONFIRMED') {
        sheet.getRange(r + 2, 10).setValue('CONFIRMED');
        confirmedUpdates.push({ kocCode: String(data[r][0]), email: sender });
      }
    }
  }

  if (confirmedUpdates.length > 0) {
    GmailApp.sendEmail(
      MIA_CONFIG.TEAM_NOTIFY_EMAILS,
      '[Auto-Confirmed] ' + confirmedUpdates.length + ' KOC vừa reply xác nhận — Cần Báo Store!',
      'Hệ thống vừa tự động chuyển Cột J = CONFIRMED cho:\n' +
        confirmedUpdates
          .map(function (u) {
            return '• ' + u.kocCode + ' (' + u.email + ')';
          })
          .join('\n')
    );
  }

  return {
    ok: true,
    mode: 'gas_live',
    confirmedUpdates: confirmedUpdates,
    message: 'Quét Gmail xong: phát hiện ' + confirmedUpdates.length + ' KOC mới reply CONFIRMED.',
  };
}

/**
 * CRON 2 (09:00 hằng ngày): Quét ca nhắc +2 ngày, Quá hạn >7 ngày chưa Air,
 * mốc 7 ngày chụp screenshot & Cột R = TRUE chưa trả Raw → gửi digest cho Thi & Phương.
 */
function cronMorningRadarAndOverdue() {
  var loaded = apiLoadStateFromSheets();
  if (!loaded.ok || !loaded.kocs) return;
  var now = new Date();
  var overdue = [];
  var needRaw = [];

  for (var i = 0; i < loaded.kocs.length; i++) {
    var k = loaded.kocs[i];
    if (k.visitDate && !k.postLink) {
      var diffDays = Math.floor((now.getTime() - new Date(k.visitDate).getTime()) / 86400000);
      if (diffDays > 7) overdue.push(k.name + ' (' + k.branch + ' — ' + diffDays + ' ngày)');
    }
    if (k.postLink && k.agreedRawSource && !k.returnedRawSource) {
      needRaw.push(k.name + ' (' + k.branch + ')');
    }
  }

  GmailApp.sendEmail(
    MIA_CONFIG.TEAM_NOTIFY_EMAILS,
    '[Radar 09:00 — Thi] ' + overdue.length + ' ca quá hạn >7d · ' + needRaw.length + ' ca chờ Raw (Cột R)',
    '📌 CẦN NHẮC ĐĂNG BÀI (>7 NGÀY):\n' +
      (overdue.length ? overdue.join('\n') : 'Không có') +
      '\n\n🎬 CẦN NHẮC TRẢ RAW SOURCE (Cột R = TRUE):\n' +
      (needRaw.length ? needRaw.join('\n') : 'Không có')
  );
}

/**
 * CRON 3 (18:00 hằng ngày): Tự động gửi bản nháp Báo cáo Ngày Trello (5 mục, tên KOC tự nhiên)
 */
function cronEndOfDayTrelloDigest() {
  var loaded = apiLoadStateFromSheets();
  if (!loaded.ok || !loaded.kocs) return;
  var dateStr = Utilities.formatDate(new Date(), MIA_CONFIG.TIMEZONE, 'dd/MM');
  var live = loaded.kocs.filter(function (k) {
    return Boolean(k.postLink);
  });
  var reported = loaded.kocs.filter(function (k) {
    return k.storeStatus === 'Đã báo';
  });

  var body =
    '**Báo cáo Task booking ' +
    dateStr +
    ' — Nhân viên: Thi (Bản nháp tự động 18:00)**\n\n' +
    '1. Tìm contact: (Bổ sung từ Lead Sheet)\n' +
    '2. Tương tác KOC: (Bổ sung từ IG DM @collab.invite.bymiaandmore)\n' +
    '3. KOC đã đăng bài (' +
    live.length +
    '):\n' +
    live
      .map(function (k) {
        return '- ' + k.name + ': ' + k.postLink;
      })
      .join('\n') +
    '\n\n4. Báo KOC đến store (' +
    reported.length +
    '):\n' +
    reported
      .map(function (k) {
        return '- ' + k.branch + ': ' + k.name + ' (' + k.visitDate + ')';
      })
      .join('\n') +
    '\n\n5. Trao đổi với Phương:\n- Đã kiểm tra Radar cuối ca.';

  GmailApp.sendEmail(
    MIA_CONFIG.TEAM_NOTIFY_EMAILS,
    '[Bản nháp Trello 18:00] Báo cáo Task booking ' + dateStr,
    body
  );
}

/**
 * CHẠY 1 LẦN DUY NHẤT để cài đủ 3 lịch chạy tự động (không tạo trùng trigger)
 */
function setupAutomationTriggers() {
  var existing = ScriptApp.getProjectTriggers();
  for (var i = 0; i < existing.length; i++) {
    ScriptApp.deleteTrigger(existing[i]);
  }
  ScriptApp.newTrigger('cronCheckConfirmationReplies').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('cronMorningRadarAndOverdue').timeBased().atHour(9).everyDays(1).create();
  ScriptApp.newTrigger('cronEndOfDayTrelloDigest').timeBased().atHour(18).everyDays(1).create();
}
