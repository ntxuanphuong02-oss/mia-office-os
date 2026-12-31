import { ApprovalItem, BranchName, KocRecord } from '../types/booking';
import {
  buildLivePortalUrl,
  canRecollab,
  canRequestRawSource,
  daysSinceVisit,
  getBranchOffer,
  gradeFromScore,
  isBranchPausedForNewBooking,
  isOverduePost,
  needs7DayPerformanceShot,
} from './scoring';
import { deriveRegionFromBranch, normalizeBranchName } from './backupCodec';

export const DM_PACING_SECONDS = 45;
export const DM_MAX_PER_BATCH = 20;
export const SHEET_QUALIFY_THRESHOLD = 75;

/**
 * KOC đã được Lead Sheet chấm đạt chuẩn (≥75đ, không bị loại cứng)
 * -> Web tự động lấy thẳng vào Hàng đợi DM ≥45s (GĐ 2), bỏ qua bước duyệt BKS/Lead.
 */
export function isSheetAutoQualified(koc: KocRecord): boolean {
  if (koc.isHistoricalArchive) return false;
  if (koc.approvalStep === '5_rejected') return false;
  if (koc.verdict === 'KHÔNG NÊN HỢP TÁC') return false;
  return (koc.score ?? 0) >= SHEET_QUALIFY_THRESHOLD;
}

export interface LeadSheetImportSummary {
  qualifiedKocs: KocRecord[];
  skippedBelowThreshold: number;
  skippedPausedBranch: number;
  skippedDuplicates: number;
  totalRowsParsed: number;
}

function splitRowFlexible(line: string, delimiter: '\t' | ','): string[] {
  if (delimiter === '\t') {
    return line.split('\t').map((c) => c.trim().replace(/^"|"$/g, ''));
  }
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseScoreCell(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/\/100/gi, '').replace(/đ/gi, '').replace(/,/g, '.').trim();
  const m = cleaned.match(/-?\d+(\.\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0]);
  return Number.isFinite(n) ? Math.round(n) : undefined;
}

function parseFollowersCell(raw: string | undefined): number {
  if (!raw) return 2500;
  const s = raw.trim().toLowerCase().replace(/,/g, '');
  if (s.endsWith('k')) {
    const n = parseFloat(s.slice(0, -1));
    return Number.isFinite(n) ? Math.round(n * 1000) : 2500;
  }
  const n = Number(s.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 2500;
}

/**
 * Parse trực tiếp dữ liệu copy từ Lead Sheet (Google Sheets TSV hoặc CSV):
 * - Tự nhận diện cột tiêu đề (Name/Tên, Handle/IG, Followers, Branch/Chi nhánh, Score/Điểm, Verdict/Kết luận, Evidence)
 *   hoặc thứ tự mặc định: Name | Handle | Followers | Branch | Score
 * - CHỈ lấy KOC đạt ≥75đ trên chi nhánh đang chạy mới (OC/Atlanta) vào thẳng Hàng đợi DM (4_approved)
 * - Tự động loại KOC <75đ, KOC bị loại cứng, chi nhánh Seattle/Kent đang tạm ngưng và handle trùng lặp.
 */
export function parseLeadSheetPaste(
  rawText: string,
  existingHandles: string[] = []
): LeadSheetImportSummary {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      qualifiedKocs: [],
      skippedBelowThreshold: 0,
      skippedPausedBranch: 0,
      skippedDuplicates: 0,
      totalRowsParsed: 0,
    };
  }

  const delimiter: '\t' | ',' = lines[0].includes('\t') ? '\t' : ',';
  const firstCols = splitRowFlexible(lines[0], delimiter).map((c) => c.toLowerCase());

  const hasHeader = firstCols.some(
    (c) =>
      c.includes('handle') ||
      c.includes('username') ||
      c.includes('instagram') ||
      c === 'ig' ||
      c.includes('điểm') ||
      c.includes('score') ||
      c.includes('tên') ||
      c === 'name'
  );

  const findCol = (matchers: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    const idx = firstCols.findIndex((c) => matchers.some((m) => c.includes(m)));
    return idx;
  };

  const nameIdx = findCol(['name', 'tên', 'koc', 'creator'], 0);
  const handleIdx = findCol(['handle', 'username', 'instagram', 'ig', 'user'], 1);
  const followersIdx = findCol(['follower', 'fl'], 2);
  const branchIdx = findCol(['branch', 'chi nhánh', 'store', 'khu vực', 'region'], 3);
  const scoreIdx = findCol(['score', 'điểm', 'total', 'tổng'], 4);
  const verdictIdx = findCol(['verdict', 'kết luận', 'status', 'trạng thái'], -1);
  const evidenceIdx = findCol(['evidence', 'bằng chứng', 'reel', 'link bài'], -1);

  const seenHandles = new Set(
    existingHandles.map((h) => h.trim().toLowerCase().replace(/^@/, ''))
  );

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const qualifiedKocs: KocRecord[] = [];
  let skippedBelowThreshold = 0;
  let skippedPausedBranch = 0;
  let skippedDuplicates = 0;

  const stamp = Date.now();

  dataLines.forEach((line, idx) => {
    const cols = splitRowFlexible(line, delimiter);
    if (cols.every((c) => !c)) return;

    const rawHandle = handleIdx >= 0 ? cols[handleIdx] : '';
    const rawName = nameIdx >= 0 ? cols[nameIdx] : '';
    if (!rawHandle && !rawName) return;

    const cleanHandleBase = (rawHandle || rawName)
      .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
      .replace(/\/.*$/, '')
      .replace(/^@/, '')
      .replace(/\s+/g, '')
      .trim();
    if (!cleanHandleBase) return;

    const handleKey = cleanHandleBase.toLowerCase();
    if (seenHandles.has(handleKey)) {
      skippedDuplicates++;
      return;
    }

    const score = scoreIdx >= 0 ? parseScoreCell(cols[scoreIdx]) : undefined;
    const verdictRaw = verdictIdx >= 0 ? (cols[verdictIdx] || '').toUpperCase() : '';
    const isRejected =
      verdictRaw.includes('KHÔNG NÊN') ||
      verdictRaw.includes('LOẠI') ||
      verdictRaw.includes('REJECT');

    if (isRejected || score === undefined || score < SHEET_QUALIFY_THRESHOLD) {
      skippedBelowThreshold++;
      return;
    }

    const rawBranch = branchIdx >= 0 ? cols[branchIdx] : 'Garden Grove';
    const branch = normalizeBranchName(rawBranch || 'Garden Grove');
    if (isBranchPausedForNewBooking(branch)) {
      skippedPausedBranch++;
      return;
    }

    seenHandles.add(handleKey);
    const region = deriveRegionFromBranch(branch);
    const followers = followersIdx >= 0 ? parseFollowersCell(cols[followersIdx]) : 2500;
    const evidenceUrl = evidenceIdx >= 0 ? cols[evidenceIdx]?.trim() || undefined : undefined;
    const handle = `@${cleanHandleBase}`;
    const name = rawName?.trim() || cleanHandleBase;

    qualifiedKocs.push({
      id: `koc-sheet-${stamp}-${idx}`,
      year: branch === 'Atlanta' ? 2027 : 2026,
      name,
      handle,
      profileUrl: `https://instagram.com/${cleanHandleBase}`,
      platform: 'Instagram',
      followers,
      region,
      branch,
      offer: getBranchOffer(branch),
      stage: 'outbound',
      approvalStep: '4_approved',
      grade: gradeFromScore(score),
      reminderCount: 0,
      chatboxStatus: 'Chưa liên hệ',
      sourceFound: 'Lead Sheet (Tự chấm ≥75đ)',
      evidenceUrl,
      dateFound: '30/12/2026',
      score,
      verdict: 'NÊN HỢP TÁC',
      isBooked: false,
      visitOutcome: 'Chờ visit',
      mailStatus: 'Chưa gửi',
      storeStatus: 'Chưa báo',
      videoAirSaved: false,
      agreedRawSource: true,
      returnedRawSource: false,
      contentStorage: 'Chưa yêu cầu',
      notes: `Sheet tự chấm ${score}đ (≥${SHEET_QUALIFY_THRESHOLD}đ) → Web tự động đưa thẳng vào Hàng đợi DM ≥45s (bỏ qua bước duyệt).`,
      updatedToday: true,
    });
  });

  return {
    qualifiedKocs,
    skippedBelowThreshold,
    skippedPausedBranch,
    skippedDuplicates,
    totalRowsParsed: dataLines.length,
  };
}

export interface DailyAutomationRadar {
  autoQualifiedFromSheet: KocRecord[];
  filteredOutBelowThreshold: KocRecord[];
  readyForDmBatch: KocRecord[];
  dueForFollowUpReminder: KocRecord[];
  needConfirmEmail: KocRecord[];
  confirmedNeedStoreNotice: KocRecord[];
  due2DayFollowUp: KocRecord[];
  overdue7Days: KocRecord[];
  due7DayScreenshot: KocRecord[];
  rawEligiblePending: KocRecord[];
  recollabEligible: KocRecord[];
  pendingGateApprovals: ApprovalItem[];
  totalActionableCount: number;
}

/**
 * Quét tự động toàn bộ KOC đang vận hành (bỏ qua historical archive):
 * - KOC đạt ≥75đ từ Lead Sheet tự động vào thẳng `readyForDmBatch` (bỏ qua bước duyệt BKS/Lead),
 *   giới hạn max 20 DM/đợt và tự loại bỏ chi nhánh Seattle/Kent đang tạm ngưng booking mới.
 * - KOC <75đ hoặc chưa chấm tự động tách sang `filteredOutBelowThreshold`.
 */
export function computeDailyAutomationRadar(
  kocs: KocRecord[],
  approvals: ApprovalItem[],
  referenceIsoDate = '2026-12-30'
): DailyAutomationRadar {
  const active = kocs.filter((k) => !k.isHistoricalArchive && k.approvalStep !== '5_rejected');

  // 1. KOC đạt ≥75đ từ Lead Sheet (chỉ OC Active, chưa mời, chưa book) -> đi thẳng vào Hàng đợi DM
  const autoQualifiedFromSheet = active.filter(
    (k) =>
      !k.isBooked &&
      !k.dateInvited &&
      k.region === 'OC' &&
      !isBranchPausedForNewBooking(k.branch) &&
      (isSheetAutoQualified(k) || k.approvalStep === '4_approved')
  );

  // 1b. KOC chưa đủ ≥75đ hoặc chưa chấm trên Sheet -> web tự động lọc bỏ khỏi Hàng đợi DM
  const filteredOutBelowThreshold = active.filter(
    (k) =>
      !k.isBooked &&
      !k.dateInvited &&
      !isSheetAutoQualified(k) &&
      k.approvalStep !== '4_approved'
  );

  // 2. Hàng đợi gửi DM giới hạn cứng max 20 DM/đợt
  const readyForDmBatch = autoQualifiedFromSheet.slice(0, DM_MAX_PER_BATCH);

  // 3. KOC điểm cao (≥75đ) đã mời, chưa chốt, số lần nhắc < 2/2, chi nhánh active
  const dueForFollowUpReminder = active.filter(
    (k) =>
      !k.isBooked &&
      Boolean(k.dateInvited) &&
      (k.score ?? 0) >= SHEET_QUALIFY_THRESHOLD &&
      k.reminderCount < 2 &&
      !isBranchPausedForNewBooking(k.branch) &&
      (Boolean(k.reminderDue) || k.chatboxStatus === 'Chưa phản hồi')
  );

  // 4. Đã chốt lịch nhưng chưa gửi Confirmation Email
  const needConfirmEmail = active.filter(
    (k) => k.isBooked && k.visitOutcome !== 'Hủy' && k.mailStatus === 'Chưa gửi'
  );

  // 5. Đã CONFIRMED email nhưng chưa báo Store (Cột K trống)
  const confirmedNeedStoreNotice = active.filter(
    (k) =>
      k.isBooked &&
      k.visitOutcome !== 'Hủy' &&
      k.mailStatus === 'CONFIRMED' &&
      k.storeStatus === 'Chưa báo'
  );

  // 6. Đã ghé quán 2–7 ngày chưa đăng bài (nhắc preview nhẹ nhàng)
  const due2DayFollowUp = active.filter((k) => {
    if (!k.isBooked || k.postLink || k.visitOutcome !== 'Đã đến') return false;
    const d = daysSinceVisit(k.visitDate, referenceIsoDate);
    return d !== null && d >= 2 && d <= 7;
  });

  // 7. Quá hạn >7 ngày chưa đăng bài
  const overdue7Days = active.filter((k) => isOverduePost(k, referenceIsoDate));

  // 8. Đủ mốc ≥7 ngày sau Air nhưng chưa chụp screenshot hiệu suất
  const due7DayScreenshot = active.filter((k) => needs7DayPerformanceShot(k, referenceIsoDate));

  // 9. Đạt cổng Cột R = TRUE & Cột S = FALSE (được phép nhắc/thu Raw Source)
  const rawEligiblePending = active.filter(
    (k) => k.isBooked && Boolean(k.postLink) && canRequestRawSource(k)
  );

  // 10. Đủ điều kiện Re-collab (OC active, Air Date ≥ 14 ngày, chưa mời lần 2)
  const recollabEligible = active.filter((k) => canRecollab(k, referenceIsoDate).eligible);

  // 11. Các mục Hard Gate vận hành còn lại (Confirm Email, Preview Video/4 Tags, Re-collab, Ngoại lệ)
  const pendingGateApprovals = approvals.filter((a) => a.status === 'pending');

  const totalActionableCount =
    readyForDmBatch.length +
    dueForFollowUpReminder.length +
    needConfirmEmail.length +
    confirmedNeedStoreNotice.length +
    overdue7Days.length +
    due7DayScreenshot.length +
    rawEligiblePending.length +
    pendingGateApprovals.length;

  return {
    autoQualifiedFromSheet,
    filteredOutBelowThreshold,
    readyForDmBatch,
    dueForFollowUpReminder,
    needConfirmEmail,
    confirmedNeedStoreNotice,
    due2DayFollowUp,
    overdue7Days,
    due7DayScreenshot,
    rawEligiblePending,
    recollabEligible,
    pendingGateApprovals,
    totalActionableCount,
  };
}

export interface CaptionAuditCheck {
  id: string;
  label: string;
  passed: boolean;
  required: boolean;
}

export interface CaptionAuditResult {
  passedAllRequired: boolean;
  checks: CaptionAuditCheck[];
  missingLabels: string[];
  suggestedRevisionDm: string;
}

/**
 * Tự động kiểm duyệt Caption Preview trước khi trình Phương duyệt Video:
 * - Đủ 4 Tags chuẩn (@miaandmoreseattle hoặc @miaandmorekent, @miaandmore.official, @miaandmoreofficial, @collab.invite.bymiaandmore)
 * - Có nhắc chi nhánh / Location
 * - Nếu Seattle/Kent có Code 15%: kiểm tra có mã code, thời hạn 30 ngày & phạm vi chi nhánh
 */
export function auditCaptionAuto(
  caption: string,
  branch: BranchName,
  kocName: string,
  discountCode?: string
): CaptionAuditResult {
  const lower = caption.toLowerCase();
  const isKent = branch === 'Kent';
  const isSeattleKent = branch === 'Kent' || branch === 'MLK Seattle';

  const branchTag = isKent ? '@miaandmorekent' : '@miaandmoreseattle';
  const branchKeywords: Record<BranchName, string[]> = {
    'Garden Grove': ['garden grove', '10130', 'oc', 'orange county'],
    'Fountain Valley': ['fountain valley', 'oc', 'orange county'],
    'MLK Seattle': ['seattle', 'mlk'],
    Kent: ['kent'],
    Atlanta: ['atlanta', 'atl'],
  };

  const checks: CaptionAuditCheck[] = [
    {
      id: 'tag-branch',
      label: `Tag ${branchTag}`,
      passed: lower.includes(branchTag),
      required: true,
    },
    {
      id: 'tag-dot-official',
      label: 'Tag @miaandmore.official',
      passed: lower.includes('@miaandmore.official'),
      required: true,
    },
    {
      id: 'tag-official',
      label: 'Tag @miaandmoreofficial',
      passed: lower.includes('@miaandmoreofficial'),
      required: true,
    },
    {
      id: 'tag-collab',
      label: 'Tag @collab.invite.bymiaandmore',
      passed: lower.includes('@collab.invite.bymiaandmore'),
      required: true,
    },
    {
      id: 'location-mention',
      label: `Nhắc đúng chi nhánh (${branch})`,
      passed: branchKeywords[branch].some((kw) => lower.includes(kw)),
      required: true,
    },
  ];

  if (isSeattleKent && discountCode) {
    checks.push(
      {
        id: 'code-mention',
        label: `Hiển thị rõ mã ${discountCode}`,
        passed: lower.includes(discountCode.toLowerCase()),
        required: true,
      },
      {
        id: 'code-30d',
        label: 'Ghi rõ hạn dùng 30 ngày (30 days)',
        passed: lower.includes('30 day') || lower.includes('30 ngày'),
        required: true,
      },
      {
        id: 'code-branch-scope',
        label: `Ghi rõ chỉ áp dụng tại ${branch}`,
        passed:
          lower.includes('only at') ||
          lower.includes('valid at') ||
          lower.includes('chỉ áp dụng'),
        required: true,
      }
    );
  }

  const missingLabels = checks.filter((c) => c.required && !c.passed).map((c) => c.label);
  const passedAllRequired = missingLabels.length === 0;

  const suggestedRevisionDm = passedAllRequired
    ? `Hi ${kocName}! 💚 Your caption has all required tags and details — you're all set to post! Thank you so much! 🌿`
    : `Hi ${kocName}! 💚 Thank you so much for sending the preview — we love it! Before posting, could you please add/update these quick caption details so everything is complete?\n${missingLabels
        .map((m) => `• ${m}`)
        .join('\n')}\nThank you so much! 🌿`;

  return {
    passedAllRequired,
    checks,
    missingLabels,
    suggestedRevisionDm,
  };
}

/**
 * Tự sinh lệnh Skill chuẩn (Codex / Antigravity) từ danh sách KOC đang chờ để chạy tự động 1 chạm.
 */
export function buildCodexSkillPrompt(
  skill: '$oc-invite-collab' | '$instagram-kol-status-tracking' | 'screen-koc-100',
  kocs: KocRecord[],
  sheetUrl: string
): string {
  const handles = kocs.map((k) => k.handle).join('\n');
  if (skill === '$oc-invite-collab') {
    return `$oc-invite-collab
Link danh sách: ${sheetUrl}
Tab: KOL OC
Số lượng đợt này: ${kocs.length} KOC (Lead Sheet đã chấm đạt ≥${SHEET_QUALIFY_THRESHOLD}đ — tự động vào thẳng Hàng đợi DM, giới hạn max 20 DM/đợt, giãn cách ≥45s/lượt).
Danh sách handle cần mời (Offer: 3 drinks + 1 food item — không mặc định code 15%):
${handles || '(Chưa có KOC ≥75đ nào trong Hàng đợi DM)'}

Yêu cầu: Kiểm tra từng handle khớp IG profile, đối chiếu Display Name thật và dừng ngay nếu gặp CAPTCHA/Action blocked.`;
  }
  if (skill === '$instagram-kol-status-tracking') {
    return `$instagram-kol-status-tracking
Link Master Sheet: ${sheetUrl}
Tab: CONTACT LIST – OC
Đọc toàn bộ DM phản hồi mới nhất trên @collab.invite.bymiaandmore cho các KOC sau và cập nhật cột Chatbox Status:
${handles || '(Tất cả KOC đang chờ reply)'}

Yêu cầu: Gắn cờ ngay các ca Yêu cầu paid / Hẹn gấp / Tin Requests lạ để chuyển Cổng duyệt Hard Gate.`;
  }
  return `screen-koc-100
Link Lead Sheet: ${sheetUrl}
Tab: KOL OC
Cập nhật điểm thang 100đ trên Lead Sheet (Nhóm A 55đ / B 3đ / C 42đ) cho các KOC chưa đủ điểm hoặc thiếu dữ liệu sau:
${handles || '(Tất cả KOC trên Sheet đã được lọc tự động)'}

Yêu cầu: Chỉ cần cập nhật điểm vào Lead Sheet — Web Office OS sẽ tự động kéo các KOC đạt ≥${SHEET_QUALIFY_THRESHOLD}đ thẳng vào Hàng đợi DM ≥45s.`;
}

/**
 * Tin nhắn tự soạn GĐ 4 — Hỏi thăm nhẹ nhàng (+2 ngày sau ghé quán) & nhắc gửi Preview 4 Tags
 */
export function buildPostVisitCheckInDm(koc: KocRecord): string {
  const name = koc.name.trim() || 'there';
  const portal = buildLivePortalUrl(koc);
  const tags =
    koc.branch === 'Kent'
      ? '@miaandmorekent @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore'
      : '@miaandmoreseattle @miaandmore.official @miaandmoreofficial @collab.invite.bymiaandmore';
  return `Hi ${name}! 🌿💚 Hope you had a wonderful time visiting Mía & More ${koc.branch}!\n\nWhenever your draft clip is ready, please send us a quick preview + caption before posting (with tags: ${tags} & Location tag Mía & More ${koc.branch}).\n\nOnce live, you can also submit your reel link${koc.agreedRawSource ? ' & raw clips' : ''} directly here: ${portal}\nThank you so much! ✨`;
}

/**
 * Tin nhắn tự soạn GĐ 4 — Nhắc lịch sự ca quá hạn >7 ngày chưa Air bài (kèm Link Portal)
 */
export function buildOverduePostDm(koc: KocRecord, daysElapsed?: number | null): string {
  const name = koc.name.trim() || 'there';
  const portal = buildLivePortalUrl(koc);
  const dayNote = daysElapsed ? ` (it's been ${daysElapsed} days since your visit)` : '';
  return `Hi ${name}! 💚 Hope you're doing great! Just gently checking in on your Mía & More ${koc.branch} video${dayNote}.\n\nIf your preview is ready, feel free to drop it here so our team can review quickly — or if it's already live, you can paste the reel link${koc.agreedRawSource ? ' & upload raw clips' : ''} in 1 step via your Portal: ${portal}\n\nLet us know if you need anything at all! 🌿`;
}

/**
 * Tin nhắn tự soạn GĐ 5 — Nhắc trả Raw Source kèm Link Portal (?k=...) (CHỈ dùng khi Cột R = TRUE)
 */
export function buildRawSourcePortalDm(koc: KocRecord): string {
  const name = koc.name.trim() || 'there';
  const portal = buildLivePortalUrl(koc);
  return `Hi ${name}! 💚 Thank you so much for sharing such a lovely reel for Mía & More ${koc.branch}! We absolutely loved it!\n\nAs agreed in our collaboration, whenever you have a quick moment, could you upload the original raw photo/video clips directly from your phone via your personal Creator Portal link below?\n🔗 ${portal}\n\nFiles will automatically sync to our content team — thank you so much! 🌿✨`;
}
