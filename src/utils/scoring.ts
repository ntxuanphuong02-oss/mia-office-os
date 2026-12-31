import {
  BranchName,
  KocRecord,
  KocScoreInput,
  KocScoreResult,
  LeadGrade,
  LikesMetric,
  ScoreVerdict,
} from '../types/booking';

export function gradeFromScore(score: number): LeadGrade {
  if (score >= 80) return 'Hạng A';
  if (score >= 65) return 'Hạng B';
  if (score >= 50) return 'Hạng C';
  return 'Loại';
}

export function isFollowerInRange(followers: number): boolean {
  return followers >= 1000 && followers < 5000;
}

/**
 * Tính số ngày đã trôi qua từ ngày ghé (mốc tham chiếu mặc định 30/12/2026) để gắn cờ Quá hạn >7 ngày
 */
export function daysSinceVisit(visitDate?: string, refDate = '2026-12-30'): number | null {
  if (!visitDate) return null;
  const ref = new Date(`${refDate}T12:00:00`);
  const d = new Date(`${visitDate}T12:00:00`);
  if (Number.isNaN(ref.getTime()) || Number.isNaN(d.getTime())) return null;
  return Math.floor((ref.getTime() - d.getTime()) / (1000 * 60 * 60 * 24));
}

export function isOverduePost(koc: KocRecord, refDate = '2026-12-30'): boolean {
  if (koc.isHistoricalArchive) return false;
  if (!koc.isBooked || koc.postLink || koc.visitOutcome === 'Hủy') return false;
  const days = daysSinceVisit(koc.visitDate, refDate);
  return days !== null && days > 7;
}

export function deriveMonthFromIsoDate(isoDate?: string): string {
  if (!isoDate) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return '';
  return `T${m[2]}/${m[1]}`;
}

export function getVisitMonth(koc: KocRecord): string {
  if (koc.visitMonth && koc.visitMonth.trim()) return koc.visitMonth.trim();
  const fromDate = deriveMonthFromIsoDate(koc.visitDate);
  if (fromDate) return fromDate;
  return koc.kpiMonth?.trim() || '';
}

export function getAirMonth(koc: KocRecord): string {
  if (koc.airMonth && koc.airMonth.trim()) return koc.airMonth.trim();
  return deriveMonthFromIsoDate(koc.airDate);
}

export function getBookedMonth(koc: KocRecord): string {
  if (koc.kpiMonth && koc.kpiMonth.trim()) return koc.kpiMonth.trim();
  return getVisitMonth(koc);
}

export function parseLikesInput(raw: string): LikesMetric | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.toLowerCase() === 'x') return 'x';
  const normalized = trimmed.replace(/,/g, '');
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return Math.round(n);
}

export function isBranchPausedForNewBooking(branch: BranchName): boolean {
  return branch === 'MLK Seattle' || branch === 'Kent';
}

export function canRecollab(
  koc: KocRecord,
  refDate = '2026-12-30'
): { eligible: boolean; daysSinceAir: number | null; reason: string } {
  const daysSinceAir = daysSinceVisit(koc.airDate, refDate);
  if (isBranchPausedForNewBooking(koc.branch) || koc.region === 'SeattleKent') {
    return {
      eligible: false,
      daysSinceAir,
      reason: 'Chi nhánh Seattle/Kent đang tạm ngưng booking mới từ 16/12/2026.',
    };
  }
  if (!koc.airDate || daysSinceAir === null) {
    return {
      eligible: false,
      daysSinceAir: null,
      reason: 'Chưa có Air Date để tính mốc ≥ 14 ngày.',
    };
  }
  if (koc.recollabDate) {
    return {
      eligible: false,
      daysSinceAir,
      reason: `Đã lên lịch/mời re-collab ngày ${koc.recollabDate}.`,
    };
  }
  if (daysSinceAir < 14) {
    return {
      eligible: false,
      daysSinceAir,
      reason: `Mới air ${daysSinceAir} ngày (cần đủ ≥ 14 ngày sau Air Date).`,
    };
  }
  return {
    eligible: true,
    daysSinceAir,
    reason: `Đủ điều kiện re-collab (${daysSinceAir} ngày sau Air Date).`,
  };
}

export function needs7DayPerformanceShot(
  koc: KocRecord,
  refDate = '2026-12-30'
): { due: boolean; daysSinceAir: number | null } {
  if (!koc.postLink || !koc.airDate) {
    return { due: false, daysSinceAir: null };
  }
  const daysSinceAir = daysSinceVisit(koc.airDate, refDate);
  const due = daysSinceAir !== null && daysSinceAir >= 7 && !koc.performanceScreenshot7d;
  return { due, daysSinceAir };
}

export function canRequestRawSource(koc: KocRecord): boolean {
  return koc.agreedRawSource === true && koc.returnedRawSource === false;
}

export function isWorkCompleted(koc: KocRecord): boolean {
  if (!koc.isBooked) return false;
  const hasPost = Boolean(koc.postLink);
  const rawOk = !koc.agreedRawSource || koc.returnedRawSource;
  return hasPost && rawOk && koc.videoAirSaved;
}

/**
 * Bảng chấm điểm KOC Thang 100 điểm theo chuẩn `booking_blueprint_task.md` (Bước 1.3 & 1.4).
 */
export function calculateKocScore(input: KocScoreInput): KocScoreResult {
  let scoreA = 0;
  let scoreB = 0;
  let scoreC = 0;
  let maxAvailable = 0;
  let missingMaxPoints = 0;

  if (input.medianComments !== null) {
    maxAvailable += 20;
    if (input.medianComments >= 20) scoreA += 20;
    else if (input.medianComments >= 10) scoreA += 15;
    else if (input.medianComments >= 5) scoreA += 10;
    else if (input.medianComments >= 2) scoreA += 4;
  } else {
    missingMaxPoints += 20;
  }

  if (input.meaningfulCommentPct !== null) {
    maxAvailable += 10;
    if (input.meaningfulCommentPct >= 50) scoreA += 10;
    else if (input.meaningfulCommentPct >= 25) scoreA += 6;
    else if (input.meaningfulCommentPct >= 10) scoreA += 3;
  } else {
    missingMaxPoints += 10;
  }

  if (input.creatorReplyPosts !== null) {
    maxAvailable += 15;
    if (input.creatorReplyPosts >= 8) scoreA += 15;
    else if (input.creatorReplyPosts >= 5) scoreA += 11;
    else if (input.creatorReplyPosts >= 2) scoreA += 6;
  } else {
    missingMaxPoints += 15;
  }

  if (input.engagementRatePct !== null) {
    maxAvailable += 10;
    if (input.engagementRatePct >= 5) scoreA += 10;
    else if (input.engagementRatePct >= 3) scoreA += 7;
    else if (input.engagementRatePct >= 1) scoreA += 4;
  } else {
    missingMaxPoints += 10;
  }

  maxAvailable += 3;
  if (input.followers >= 1000 && input.followers < 5000) {
    scoreB = 3;
  }

  if (input.ocPostsIn12 !== null) {
    maxAvailable += 12;
    if (input.ocPostsIn12 >= 10) scoreC += 12;
    else if (input.ocPostsIn12 >= 8) scoreC += 9;
    else if (input.ocPostsIn12 >= 6) scoreC += 6;
  } else {
    missingMaxPoints += 12;
  }

  if (input.fbPostsIn12 !== null) {
    maxAvailable += 10;
    if (input.fbPostsIn12 >= 8) scoreC += 10;
    else if (input.fbPostsIn12 >= 5) scoreC += 6;
    else if (input.fbPostsIn12 >= 3) scoreC += 3;
  } else {
    missingMaxPoints += 10;
  }

  if (input.medianViews !== null) {
    maxAvailable += 10;
    if (input.medianViews >= 3000) scoreC += 10;
    else if (input.medianViews >= 1500) scoreC += 7;
    else if (input.medianViews >= 1000) scoreC += 4;
  } else {
    missingMaxPoints += 10;
  }

  if (input.postsIn30Days !== null) {
    maxAvailable += 5;
    if (input.postsIn30Days >= 8) scoreC += 5;
    else if (input.postsIn30Days >= 4) scoreC += 3;
    else if (input.postsIn30Days >= 1) scoreC += 1;
  } else {
    missingMaxPoints += 5;
  }

  maxAvailable += 5;
  if (input.qualityClearVisual) scoreC += 2;
  if (input.qualityDishOpinion) scoreC += 2;
  if (input.qualityShopAddress) scoreC += 1;

  const rawEarned = scoreA + scoreB + scoreC;
  const finalScore =
    maxAvailable > 0 ? Math.round((rawEarned / maxAvailable) * 100 * 10) / 10 : 0;

  const hardFailReasons: string[] = [];
  if (input.notInOC) hardFailReasons.push('Không ở hoặc không hoạt động tại khu vực mục tiêu');
  if (input.noPostIn60Days) hardFailReasons.push('Không có bài mới trong 60 ngày gần nhất');
  if (input.followers >= 3000 && input.medianComments !== null && input.medianComments < 2) {
    hardFailReasons.push('Từ 3.000 follower nhưng trung vị < 2 bình luận/bài');
  }
  if (input.botCommentsOver50Pct) hardFailReasons.push('Từ ≥50% bình luận có vẻ do bot');
  if (input.repeatedCommenters8Of12) {
    hardFailReasons.push('Cùng một nhóm tài khoản bình luận lặp lại ở ≥8/12 bài');
  }
  if (input.undisclosedSponsoredAd) {
    hardFailReasons.push('Có bằng chứng nhận hợp tác nhưng không ghi nhãn quảng cáo');
  }

  let verdict: ScoreVerdict;
  let summaryNote = '';

  const commentsUnavailable = input.medianComments === null;
  const ocQualified = !input.notInOC && !input.noPostIn60Days && (input.ocPostsIn12 ?? 0) >= 6;

  if (hardFailReasons.length > 0) {
    verdict = 'KHÔNG NÊN HỢP TÁC';
    summaryNote = `Loại cứng (${hardFailReasons.length} vi phạm): ${hardFailReasons.join('; ')}.`;
  } else if (missingMaxPoints > 10 || commentsUnavailable) {
    verdict = 'CHƯA ĐỦ DỮ LIỆU';
    summaryNote = commentsUnavailable
      ? 'Không xem được bình luận — chưa mời.'
      : `Thiếu ${missingMaxPoints} điểm tối đa (>10đ) — cần kiểm tra bổ sung trước khi mời.`;
  } else if (
    finalScore >= 75 &&
    ocQualified &&
    (input.medianComments ?? 0) >= 5 &&
    (input.creatorReplyPosts ?? 0) >= 2
  ) {
    verdict = 'NÊN HỢP TÁC';
    summaryNote = `Đạt chuẩn ưu tiên mời OC (${finalScore}/100đ, tương tác thật tốt, chủ kênh chăm reply).`;
  } else if (finalScore >= 60) {
    verdict = 'CÂN NHẮC';
    summaryNote = `Đạt ${finalScore}/100đ nhưng chưa đủ toàn bộ điều kiện "Nên hợp tác" — chỉ mời thử nhỏ.`;
  } else {
    verdict = 'KHÔNG NÊN HỢP TÁC';
    summaryNote = `Tổng điểm ${finalScore}/100đ (<60đ) — bỏ qua, ghi lý do vào Lead Sheet.`;
  }

  return {
    scoreA,
    scoreB,
    scoreC,
    rawEarned,
    maxAvailable,
    missingMaxPoints,
    finalScore,
    verdict,
    grade: hardFailReasons.length > 0 ? 'Loại' : gradeFromScore(finalScore),
    hardFailReasons,
    summaryNote,
  };
}

export function computeER(koc: KocRecord): {
  erPct: number | null;
  group: 'Top reach' | 'Top cân đối' | 'Top tương tác' | 'Hiệu quả kém' | 'Thiếu data';
} {
  if (
    typeof koc.views !== 'number' ||
    !Number.isFinite(koc.views) ||
    koc.views <= 0 ||
    typeof koc.likes !== 'number' ||
    !Number.isFinite(koc.likes) ||
    koc.likes < 0 ||
    typeof koc.comments !== 'number' ||
    !Number.isFinite(koc.comments) ||
    koc.comments < 0
  ) {
    return { erPct: null, group: 'Thiếu data' };
  }
  const erPct = Math.round(((koc.likes + koc.comments) / koc.views) * 10000) / 100;
  if (koc.views >= 15000 && erPct >= 3.5) return { erPct, group: 'Top cân đối' };
  if (koc.views >= 15000) return { erPct, group: 'Top reach' };
  if (erPct >= 5) return { erPct, group: 'Top tương tác' };
  if (koc.views >= 4000 && erPct >= 2.5) return { erPct, group: 'Top cân đối' };
  return { erPct, group: 'Hiệu quả kém' };
}

export function buildRawFolderName(koc: KocRecord): string {
  const datePart = (koc.visitDate || koc.airDate || '2026-12-30').replace(/-/g, '');
  const cleanHandle = koc.handle.replace(/^@/, '').trim();
  const branchShort =
    koc.branch === 'MLK Seattle'
      ? 'MLK Seattle'
      : koc.branch === 'Kent'
        ? 'Kent'
        : koc.branch;
  return `${datePart} - ${cleanHandle} - ${branchShort}`;
}

export function getBranchDriveFolder(branch: BranchName): 'OC' | 'Kent' | 'MLK Seattle' {
  if (branch === 'Kent') return 'Kent';
  if (branch === 'MLK Seattle') return 'MLK Seattle';
  return 'OC';
}

export function getBranchOffer(branch: BranchName): string {
  if (branch === 'Garden Grove' || branch === 'Fountain Valley' || branch === 'Atlanta') {
    return '3 drinks + 1 food item';
  }
  return '3 foods + 3 drinks';
}

export function buildOutboundDmDraft(koc: KocRecord): string {
  const displayName = koc.name.trim() || 'there';
  if (koc.region === 'OC' || koc.region === 'Atlanta') {
    return `Hi ${displayName}! 🌿✨\n\nWe love your ${koc.branch} food content and would be thrilled to invite you for a hosted collaboration at Mía & More (${koc.branch})!\n\n🥤 Hosted Offer: ${koc.offer}\n📍 Location: Mía & More ${koc.branch}\n🎬 Deliverable: 1 short-form Reel/TikTok sharing your honest experience + tagging our pages & location.\n\nWould you be interested in visiting us soon? If yes, please let us know your preferred date, time, email, and phone number so we can prepare everything for you! 💚`;
  }
  return `Hi ${displayName}! 🌿✨\n\n[LƯU Ý: Seattle/Kent đang TẠM NGƯNG booking mới từ 16/12/2026 — chỉ dùng khi được mở lại hoặc follow-up hậu kỳ]\n\nOffer cũ: 3 foods + 3 drinks + Exclusive 15% OFF code (${displayName.replace(/\s+/g, '')}15).`;
}

export function buildFollowUpDmDraft(koc: KocRecord): string {
  const displayName = koc.name.trim() || 'there';
  const livePortal = buildLivePortalUrl(koc);
  if (!koc.isBooked) {
    return `Hi ${displayName}! 🌿 Just gently following up on our hosted collaboration invite at Mía & More (${koc.branch}) — offer ${koc.offer}. Let us know if you'd love to stop by soon! 💚`;
  }
  if (!koc.postLink) {
    return `Hi ${displayName}! 💚 Hope you enjoyed your visit to Mía & More ${koc.branch}! Just checking in to see if you need any details for your video/preview (remember to send preview before posting + tag our 4 pages & location). Here's your KOC Portal link to submit your post${koc.agreedRawSource ? ' & raw clips' : ''}: ${livePortal}`;
  }
  if (koc.agreedRawSource && !koc.returnedRawSource) {
    return `Hi ${displayName}! Thank you so much for your awesome reel for Mía & More ${koc.branch}! 💚 Whenever convenient, could you please upload the raw clips via your KOC Portal link (${livePortal}) so our team can feature them? Thank you!`;
  }
  return `Hi ${displayName}! Thank you so much for collaborating with Mía & More ${koc.branch}! We loved your content and hope to welcome you back soon 💚`;
}

export function buildLivePortalUrl(koc: KocRecord): string {
  const code = koc.kocCode || koc.id;
  if (
    typeof window !== 'undefined' &&
    window.location &&
    /^https?:/.test(window.location.origin)
  ) {
    return `${window.location.origin}${window.location.pathname}?k=${encodeURIComponent(code)}`;
  }
  return koc.portalLink || `https://miaandmore.portal/?k=${encodeURIComponent(code)}`;
}

export function buildConfirmEmailSubject(koc: KocRecord): string {
  return `Mía & More x ${koc.name} | Collaboration ${koc.branch}`;
}

export function buildConfirmEmailBody(koc: KocRecord): string {
  const isOC = koc.region === 'OC';
  const branchAddr =
    koc.branch === 'Garden Grove'
      ? 'Mía & More Garden Grove - 10130 Garden Grove Blvd, Unit 105, Garden Grove, CA 92843'
      : koc.branch === 'Fountain Valley'
        ? 'Mía & More Fountain Valley - Fountain Valley, CA'
        : koc.branch === 'Kent'
          ? 'Mía & More Kent - Kent, WA'
          : koc.branch === 'Atlanta'
            ? 'Mía & More Atlanta - GA'
            : 'Mía & More Seattle MLK - MLK Jr Way S, Seattle, WA';

  const storeContact =
    koc.branch === 'Garden Grove'
      ? 'Ms. Mi - (657) 267-1146'
      : 'Store Manager';

  const tags =
    koc.branch === 'Kent'
      ? '@miaandmorekent, @miaandmore.official, @miaandmoreofficial & @collab.invite.bymiaandmore'
      : '@miaandmoreseattle, @miaandmore.official, @miaandmoreofficial & @collab.invite.bymiaandmore';

  const portalUrl = buildLivePortalUrl(koc);

  const codeBlock =
    !isOC && koc.discountCode
      ? `\nExclusive Perk for Your Community:\n- Exclusive 15% OFF discount code: ${koc.discountCode}\n- Valid: 30 days from the day your content goes live\n- Location: Valid only at our ${koc.branch} location.\n`
      : '';

  const rawBlock = koc.agreedRawSource
    ? `\nRaw Files / Source Clips:\nOnce your content goes live, please upload original raw photo/video clips via your Creator Portal link (${portalUrl}).\n`
    : '';

  return `Dear ${koc.name},

We’re so excited to welcome you to Mía & More ${koc.branch}! Here’s a quick summary of our collaboration:

📍 Visit Details:
- Date & Time: ${koc.visitDate || '[Ngày ghé]'} at ${koc.visitTime || '[Giờ ghé]'}
- Location: ${branchAddr}
- Store Contact: ${storeContact}
- Your Phone Number: ${koc.phone || '[SĐT KOC]'}
- Hosted Offer: ${koc.offer}

Content Creation:
- Deliverable: 1 short-form video (min 30s) sharing your honest experience.
- Posting Timeline: Ideally within 7–10 days after your visit.
- Tags & Collaborator: ${tags}
- Location Tag: Please add/tag Mía & More ${koc.branch}.
- Creator Portal (submit live reel link${koc.agreedRawSource ? ' & raw clips' : ''}): ${portalUrl}
${codeBlock}${rawBlock}
A Few Small Notes:
- Preview: Please send us a quick preview (video + caption) before posting so we can confirm location, tags, and details.
- Usage: Mía & More may repost your final video with proper credit.

Please reply to this email to CONFIRM these details, and we’ll have everything ready for your visit!

Best regards,
Thi — Booking Team, Mía & More`;
}

export function buildConfirmEmailDraft(koc: KocRecord): string {
  return `From: booking.miaandmore@gmail.com
To: ${koc.email || '[Thiếu email KOC]'}
Subject: ${buildConfirmEmailSubject(koc)}

${buildConfirmEmailBody(koc)}`;
}

export function buildGmailComposeUrl(to: string, subject: string, body: string): string {
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: to.trim(),
    su: subject,
    body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function buildStoreNoticeText(koc: KocRecord): string {
  return `📢 BÁO LỊCH KOC ĐẾN STORE — ${koc.branch.toUpperCase()}
• Tên KOC: ${koc.name} (${koc.handle})
• SĐT: ${koc.phone || 'Chưa cập nhật'}
• Ngày giờ ghé: ${koc.visitDate || 'TBD'} lúc ${koc.visitTime || 'TBD'}
• Chi nhánh: ${koc.branch}
• Offer miễn phí: ${koc.offer}${koc.discountCode ? `\n• Code 15%: ${koc.discountCode} (kích hoạt sau khi bài live, valid 30 ngày tại ${koc.branch})` : ''}
• Trạng thái Email: ${koc.mailStatus}
Nhờ Store hỗ trợ tiếp đón KOC giúp team Booking (Thi) nhé! 💚`;
}

function stripInternalKocCodes(text: string): string {
  return text
    .replace(/\b[OSA]-\d{1,5}\b/gi, '')
    .replace(/\(\s*\)/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function buildDailyTrelloReport(kocs: KocRecord[], dateStr = '30/12'): string {
  const activeKocs = kocs.filter((k) => !k.isHistoricalArchive || k.updatedToday === true);
  const safeName = (k: KocRecord) => stripInternalKocCodes(k.name);

  const foundToday = activeKocs.filter((k) => !k.isBooked && k.dateFound === `${dateStr}/2026`);
  const interacted = activeKocs.filter((k) => k.updatedToday || k.dateInvited);
  const replied = activeKocs.filter(
    (k) => k.chatboxStatus !== 'Chưa liên hệ' && k.chatboxStatus !== 'Chưa phản hồi'
  );
  const confirmed = activeKocs.filter((k) => k.chatboxStatus === 'Đồng ý hẹn');
  const paidAsk = activeKocs.filter((k) => k.chatboxStatus === 'Yêu cầu paid');
  const negotiating = activeKocs.filter((k) => k.chatboxStatus === 'Đã phản hồi');
  const livePosts = activeKocs.filter((k) => Boolean(k.postLink));
  const storeReported = activeKocs.filter((k) => k.storeStatus === 'Đã báo' && k.isBooked);

  const groupByBranch = (branch: BranchName) =>
    storeReported
      .filter((k) => k.branch === branch)
      .map((k) => `${safeName(k)} (${k.visitDate || ''} ${k.visitTime || ''})`)
      .join(', ');

  const rawReport = `**Báo cáo Task booking ${dateStr} — Nhân viên: Thi**

1. Tìm contact (${foundToday.length})
${foundToday.length > 0 ? foundToday.map((k) => `- ${safeName(k)} (${k.branch}): ${k.profileUrl} — ${k.score ?? '?'}đ (${k.verdict ?? 'Chưa đủ điểm Sheet — tự lọc'})`).join('\n') : '- Không phát sinh contact mới trong ca.'}

2. Tương tác KOC
- Đã nhắn tin: ${interacted.length} (tổng hội thoại mời mới + trao đổi trong ngày)
- Phản hồi: ${replied.length}
  • Chốt (${confirmed.length}): ${confirmed.map((k) => safeName(k)).join(', ') || 'Chưa có'}
  • Yêu cầu phí (${paidAsk.length}): ${paidAsk.map((k) => `${safeName(k)} (${stripInternalKocCodes(k.paidFeeAsk || 'chưa nêu mức phí')})`).join(', ') || 'Không có'}
  • Đang hẹn lịch / deal (${negotiating.length}): ${negotiating.map((k) => safeName(k)).join(', ') || 'Không có'}

3. KOC đã đăng bài (${livePosts.length})
${livePosts.length > 0 ? livePosts.map((k) => `- ${safeName(k)}: ${k.postLink}${k.videoAirSaved ? ' | 🎬 Đã lưu Video Air' : ' | ⚠️ Chưa lưu Video Air'}${k.returnedRawSource ? ` | ✅ Đã trả Raw (${k.driveFolderLink || buildRawFolderName(k)})` : k.agreedRawSource ? ' | ⏳ Đang nhắc Raw (Cột R = TRUE)' : ' | (Không trả Raw)'}`).join('\n') : '- Chưa có bài mới lên sóng trong ngày.'}

4. Báo KOC đến store (${storeReported.length})
- Garden Grove: ${groupByBranch('Garden Grove') || 'Không có'}
- Fountain Valley: ${groupByBranch('Fountain Valley') || 'Không có'}
- MLK: ${groupByBranch('MLK Seattle') || 'Không có'}
- Kent: ${groupByBranch('Kent') || 'Không có'}

5. Trao đổi với Phương
- KOC OC đạt ≥75đ từ Lead Sheet đã tự động vào thẳng Bước 1 (Mời DM ≥45s); toàn bộ khâu Confirm Email, soi Preview 4 Tags & thu Raw do Thi chủ động thực hiện.
- Đã rà soát các ca quá hạn >7 ngày chưa đăng bài và các video Air chưa lưu về Kho Drive Video Air.`;

  return rawReport
    .split('\n')
    .map((line) => stripInternalKocCodes(line))
    .join('\n');
}
