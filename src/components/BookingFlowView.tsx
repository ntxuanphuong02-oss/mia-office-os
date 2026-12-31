import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Send,
  Copy,
  CheckCircle2,
  ExternalLink,
  AlertTriangle,
  X,
  Mail,
  Store,
  Video,
  Film,
  Bell,
  Plus,
  RefreshCw,
  FileSpreadsheet,
  Camera,
  Zap,
  Clock,
  Play,
  Square,
  Sparkles,
  Terminal,
  Link2,
  ShieldAlert,
  MessageCircle,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  ActiveYear,
  BookingStepId,
  BranchName,
  KocRecord,
  LeadApprovalStep,
  LeadGrade,
  VisitOutcome,
} from '../types/booking';
import { MIA_LINKS } from '../data/seedData';
import {
  auditCaptionAuto,
  buildCodexSkillPrompt,
  buildOverduePostDm,
  buildPostVisitCheckInDm,
  buildRawSourcePortalDm,
  computeDailyAutomationRadar,
  DM_MAX_PER_BATCH,
  DM_PACING_SECONDS,
  isSheetAutoQualified,
  LeadSheetImportSummary,
  parseLeadSheetPaste,
  SHEET_QUALIFY_THRESHOLD,
} from '../utils/automation';
import {
  isGasEnvironment,
  pullQualifiedLeadsFromGas,
  scanGmailRepliesViaGas,
  sendConfirmEmailViaGas,
  syncSheetsFromGas,
} from '../utils/gasBridge';
import { normalizeKocRecord } from '../utils/backupCodec';
import {
  buildConfirmEmailBody,
  buildConfirmEmailDraft,
  buildConfirmEmailSubject,
  buildDailyTrelloReport,
  buildFollowUpDmDraft,
  buildGmailComposeUrl,
  buildLivePortalUrl,
  buildOutboundDmDraft,
  buildRawFolderName,
  buildStoreNoticeText,
  canRecollab,
  canRequestRawSource,
  computeER,
  daysSinceVisit,
  deriveMonthFromIsoDate,
  getBranchOffer,
  gradeFromScore,
  isBranchPausedForNewBooking,
  isOverduePost,
  needs7DayPerformanceShot,
  parseLikesInput,
} from '../utils/scoring';

interface BookingFlowViewProps {
  kocs: KocRecord[];
  activeStep: BookingStepId;
  onChangeStep: (step: BookingStepId) => void;
  activeYear: ActiveYear;
  onChangeYear: (y: ActiveYear) => void;
  onOpenScorer: () => void;
  onUpdateKoc: (id: string, patch: Partial<KocRecord>, auditAction?: string) => void;
  onBookKoc: (
    id: string,
    details: {
      branch: BranchName;
      offer: string;
      visitDate: string;
      visitTime: string;
      email: string;
      phone: string;
      agreedRawSource: boolean;
      notes: string;
    }
  ) => void;
  onImportQualifiedLeads: (summary: LeadSheetImportSummary) => void;
  onMarkDmSent: (koc: KocRecord) => void;
  onPreviewKocPortal: (kocCode: string) => void;
  onOpenMonthlyReport?: () => void;
  onOpenReports?: () => void;
  onNotify: (msg: string) => void;
}

/**
 * Quy trình 5 bước nối tiếp cho 1 mình Thi (không qua bước duyệt trung gian):
 * 1: Nhập Sheet ≥75đ & Mời DM (≥45s)
 * 2: Gửi Confirm Email & Báo Store
 * 3: Sau ghé quán, Hỏi thăm, Soi 4 Tags & Air bài
 * 4: Thu Raw Source (chỉ hiện Cột R = TRUE & chưa trả)
 * 5: Hoàn tất, Số liệu 7d & Báo cáo Ngày
 */
export function getKocStep(koc: KocRecord): BookingStepId {
  if (!koc.isBooked) return 1;
  if (
    !koc.postLink &&
    koc.visitOutcome === 'Chờ visit' &&
    (koc.mailStatus !== 'CONFIRMED' || koc.storeStatus !== 'Đã báo')
  ) {
    return 2;
  }
  if (!koc.postLink) return 3;
  if (koc.agreedRawSource && !koc.returnedRawSource) return 4;
  if (!koc.videoAirSaved) return 3;
  return 5;
}

const STEPS: { id: BookingStepId; num: string; title: string; hint: string }[] = [
  { id: 1, num: 'BƯỚC 1', title: 'Nhập Sheet & Mời DM', hint: 'Lấy KOC ≥75đ · Gửi DM ≥45s' },
  { id: 2, num: 'BƯỚC 2', title: 'Email & Báo Store', hint: 'Confirm Email → Báo Store' },
  { id: 3, num: 'BƯỚC 3', title: 'Hỏi thăm & Air bài', hint: 'Nhắc >7d · Soi 4 Tags · Video' },
  { id: 4, num: 'BƯỚC 4', title: 'Thu Raw Source', hint: 'Chỉ Cột R = TRUE · Drive' },
  { id: 5, num: 'BƯỚC 5', title: 'Hoàn tất & Báo cáo', hint: 'Views · ER% · SS 7d · Trello' },
];

const SAMPLE_SHEET_PASTE = `Name\tHandle\tFollowers\tBranch\tScore\tVerdict
Jenny Bui\t@jennybui.oceats\t3150\tGarden Grove\t88\tNÊN HỢP TÁC
Dylan Nguyen\t@dylan.fvboba\t2480\tFountain Valley\t81\tNÊN HỢP TÁC
Kaitlyn Ho\t@kaitlyn.lowscore\t1900\tGarden Grove\t64\tCÂN NHẮC
Sammy Kent\t@sammy.kentfood\t3600\tKent\t90\tNÊN HỢP TÁC`;

function buildDefaultSampleCaption(koc: KocRecord | null): string {
  if (!koc) {
    return 'Had the best sugarcane drinks at Mía & More Garden Grove! 🌿🥤 @miaandmoreseattle @miaandmore.official @miaandmoreofficial';
  }
  const branchTag = koc.branch === 'Kent' ? '@miaandmorekent' : '@miaandmoreseattle';
  return `Had the best drinks at Mía & More ${koc.branch}! 🌿🥤 Come check them out! ${branchTag} @miaandmore.official @miaandmoreofficial`;
}

export const BookingFlowView: React.FC<BookingFlowViewProps> = ({
  kocs,
  activeStep,
  onChangeStep,
  activeYear,
  onChangeYear,
  onOpenScorer,
  onUpdateKoc,
  onBookKoc,
  onImportQualifiedLeads,
  onMarkDmSent,
  onPreviewKocPortal,
  onOpenMonthlyReport,
  onOpenReports,
  onNotify,
}) => {
  const [regionFilter, setRegionFilter] = useState<'ALL' | 'OC' | 'SeattleKent'>('ALL');
  const [showArchive, setShowArchive] = useState(false);
  const [detailKocId, setDetailKocId] = useState<string | null>(null);
  const [drawerTab, setDrawerTab] = useState<'info' | 'templates' | 'metrics'>('info');

  // GAS & Sync state
  const gasLive = isGasEnvironment();
  const [gasBusy, setGasBusy] = useState(false);

  // Bước 1: Lead Sheet Paste + Hidden <75đ drawer + ≥45s DM Pacing + AI Skill prompt
  const [showSheetPaste, setShowSheetPaste] = useState(false);
  const [sheetPasteText, setSheetPasteText] = useState('');
  const [lastImportReport, setLastImportReport] = useState<string | null>(null);
  const [showFilteredBelow, setShowFilteredBelow] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [sentThisBatch, setSentThisBatch] = useState(0);
  const [emergencyStopped, setEmergencyStopped] = useState(false);
  const [showSkillDrawer, setShowSkillDrawer] = useState(false);
  const [skillType, setSkillType] = useState<
    '$oc-invite-collab' | '$instagram-kol-status-tracking'
  >('$oc-invite-collab');

  // Bước 3: Inline Caption 4-Tags Auditor & Post link inputs
  const [showCaptionAuditor, setShowCaptionAuditor] = useState(false);
  const [auditKocId, setAuditKocId] = useState<string>('');
  const [draftCaption, setDraftCaption] = useState('');
  const [postInputs, setPostInputs] = useState<Record<string, string>>({});
  const [likesDrafts, setLikesDrafts] = useState<Record<string, string>>({});

  // Bước 5: Collapsible Trello / Portal / Cron panels
  const [showTrelloBox, setShowTrelloBox] = useState(true);
  const [showPortalLauncher, setShowPortalLauncher] = useState(false);
  const [showGasCronPanel, setShowGasCronPanel] = useState(false);
  const [trelloDate, setTrelloDate] = useState('30/12');

  // Chốt lịch modal (Bước 1 → Bước 2)
  const [bookModalKocId, setBookModalKocId] = useState<string | null>(null);
  const [bookBranch, setBookBranch] = useState<BranchName>('Garden Grove');
  const [bookDate, setBookDate] = useState('2027-01-03');
  const [bookTime, setBookTime] = useState('14:30');
  const [bookEmail, setBookEmail] = useState('');
  const [bookPhone, setBookPhone] = useState('');
  const [bookRaw, setBookRaw] = useState(true);

  // Confirm Email Form Modal (Bước 2 — điền sẵn toàn bộ thông tin & gửi tự động)
  const [emailModalKocId, setEmailModalKocId] = useState<string | null>(null);
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const yearKocs = useMemo(
    () =>
      kocs
        .filter((k) => k.year === activeYear)
        .filter((k) => (showArchive ? true : !k.isHistoricalArchive))
        .filter((k) => regionFilter === 'ALL' || k.region === regionFilter),
    [kocs, activeYear, regionFilter, showArchive]
  );

  // Tách rõ KOC đủ điểm ≥75đ (hiển thị chính ở Bước 1) và KOC <75đ (ẩn gọn)
  const step1ActionableKocs = useMemo(
    () =>
      yearKocs.filter(
        (k) =>
          !k.isBooked &&
          k.approvalStep !== '5_rejected' &&
          (k.approvalStep === '4_approved' || isSheetAutoQualified(k) || Boolean(k.dateInvited))
      ),
    [yearKocs]
  );

  const step1FilteredOutKocs = useMemo(
    () =>
      yearKocs.filter(
        (k) =>
          !k.isBooked &&
          k.approvalStep !== '5_rejected' &&
          k.approvalStep !== '4_approved' &&
          !isSheetAutoQualified(k) &&
          !k.dateInvited
      ),
    [yearKocs]
  );

  const stepCounts = useMemo(() => {
    const map: Record<BookingStepId, number> = { 1: step1ActionableKocs.length, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const k of yearKocs) {
      if (!k.isBooked || k.approvalStep === '5_rejected') continue;
      map[getKocStep(k)] += 1;
    }
    return map;
  }, [yearKocs, step1ActionableKocs]);

  const currentItems = useMemo(() => {
    if (activeStep === 1) return step1ActionableKocs;
    return yearKocs.filter(
      (k) => k.isBooked && k.approvalStep !== '5_rejected' && getKocStep(k) === activeStep
    );
  }, [yearKocs, activeStep, step1ActionableKocs]);

  const radar = useMemo(() => computeDailyAutomationRadar(kocs, []), [kocs]);
  const bookedActiveKocs = useMemo(
    () => kocs.filter((k) => !k.isHistoricalArchive && k.isBooked),
    [kocs]
  );

  const selectedAuditKoc =
    bookedActiveKocs.find((k) => k.id === auditKocId) ||
    currentItems.find((k) => k.isBooked) ||
    bookedActiveKocs[0] ||
    null;

  const effectiveCaptionText =
    draftCaption || buildDefaultSampleCaption(selectedAuditKoc);

  const captionAudit = useMemo(() => {
    if (!selectedAuditKoc) return null;
    return auditCaptionAuto(
      effectiveCaptionText,
      selectedAuditKoc.branch,
      selectedAuditKoc.name,
      selectedAuditKoc.discountCode
    );
  }, [effectiveCaptionText, selectedAuditKoc]);

  const skillPromptText = useMemo(() => {
    if (skillType === '$oc-invite-collab') {
      return buildCodexSkillPrompt(skillType, radar.readyForDmBatch, MIA_LINKS.leadSheet);
    }
    return buildCodexSkillPrompt(
      '$instagram-kol-status-tracking',
      radar.dueForFollowUpReminder,
      MIA_LINKS.masterSheet
    );
  }, [skillType, radar]);

  const dailyTrelloText = useMemo(
    () => buildDailyTrelloReport(kocs, trelloDate),
    [kocs, trelloDate]
  );

  const detailKoc = kocs.find((k) => k.id === detailKocId) || null;
  const bookKoc = kocs.find((k) => k.id === bookModalKocId) || null;
  const emailModalKoc = kocs.find((k) => k.id === emailModalKocId) || null;

  const copy = (txt: string, label: string) => {
    navigator.clipboard?.writeText(txt);
    onNotify(`Đã copy ${label}`);
  };

  // --- Automation Handlers ---
  const handleGasSyncAll = async () => {
    setGasBusy(true);
    try {
      const res = await syncSheetsFromGas();
      if (res.ok && res.qualifiedLeads && res.qualifiedLeads.length > 0) {
        const existingSet = new Set(kocs.map((k) => k.handle.toLowerCase().replace(/^@/, '')));
        const normalized = res.qualifiedLeads
          .map((raw, i) =>
            normalizeKocRecord({ ...raw, approvalStep: '4_approved', stage: 'outbound' }, i)
          )
          .filter((k) => !existingSet.has(k.handle.toLowerCase().replace(/^@/, '')));
        if (normalized.length > 0) {
          onImportQualifiedLeads({
            qualifiedKocs: normalized,
            skippedBelowThreshold: res.skippedBelowThresholdCount ?? 0,
            skippedPausedBranch: 0,
            skippedDuplicates: res.qualifiedLeads.length - normalized.length,
            totalRowsParsed: res.qualifiedLeads.length + (res.skippedBelowThresholdCount ?? 0),
          });
        }
      }
      onNotify(res.message);
    } catch (err) {
      onNotify(`Lỗi đồng bộ Sheet: ${String(err)}`);
    } finally {
      setGasBusy(false);
    }
  };

  const handlePullQualifiedFromSheet = async () => {
    if (!gasLive) {
      setShowSheetPaste((s) => !s);
      return;
    }
    setGasBusy(true);
    try {
      const res = await pullQualifiedLeadsFromGas();
      if (res.ok && res.qualifiedLeads && res.qualifiedLeads.length > 0) {
        const existingSet = new Set(kocs.map((k) => k.handle.toLowerCase().replace(/^@/, '')));
        const normalized = res.qualifiedLeads
          .map((raw, i) =>
            normalizeKocRecord({ ...raw, approvalStep: '4_approved', stage: 'outbound' }, i)
          )
          .filter((k) => !existingSet.has(k.handle.toLowerCase().replace(/^@/, '')));
        onImportQualifiedLeads({
          qualifiedKocs: normalized,
          skippedBelowThreshold: res.skippedBelowThresholdCount ?? 0,
          skippedPausedBranch: 0,
          skippedDuplicates: res.qualifiedLeads.length - normalized.length,
          totalRowsParsed: res.qualifiedLeads.length + (res.skippedBelowThresholdCount ?? 0),
        });
      }
      onNotify(res.message);
    } catch (err) {
      onNotify(`Lỗi kéo Lead Sheet: ${String(err)}`);
    } finally {
      setGasBusy(false);
    }
  };

  const handleRunPasteImport = () => {
    if (!sheetPasteText.trim()) {
      onNotify('Hãy dán các dòng copy từ Google Sheets (hoặc bấm "Dán thử 4 dòng mẫu").');
      return;
    }
    const summary = parseLeadSheetPaste(sheetPasteText, kocs.map((k) => k.handle));
    onImportQualifiedLeads(summary);
    setLastImportReport(
      `Đã lấy thẳng ${summary.qualifiedKocs.length} KOC đạt ≥${SHEET_QUALIFY_THRESHOLD}đ vào danh sách mời bên dưới · Tự lọc bỏ ${summary.skippedBelowThreshold} ca <${SHEET_QUALIFY_THRESHOLD}đ${
        summary.skippedPausedBranch > 0 ? `, ${summary.skippedPausedBranch} ca Seattle/Kent` : ''
      }.`
    );
    if (summary.qualifiedKocs.length > 0) {
      setSheetPasteText('');
      setShowSheetPaste(false);
    }
  };

  const handleSendPacedDm = (koc: KocRecord) => {
    if (isBranchPausedForNewBooking(koc.branch)) {
      onNotify('Seattle/Kent đang tạm ngưng mời mới từ 16/12/2026.');
      return;
    }
    if (emergencyStopped) {
      onNotify('Đang dừng khẩn cấp. Bấm "Mở lại" sau khi kiểm tra IG.');
      return;
    }
    if (cooldownSec > 0) {
      onNotify(`Đang giãn cách an toàn — chờ ${cooldownSec}s.`);
      return;
    }
    if (sentThisBatch >= DM_MAX_PER_BATCH) {
      onNotify(`Đã đạt giới hạn tối đa ${DM_MAX_PER_BATCH} DM/đợt.`);
      return;
    }
    navigator.clipboard?.writeText(buildOutboundDmDraft(koc));
    onMarkDmSent(koc);
    setSentThisBatch((c) => c + 1);
    setCooldownSec(DM_PACING_SECONDS);
  };

  const handleSendPacedFollowUp = (koc: KocRecord) => {
    if (isBranchPausedForNewBooking(koc.branch)) return;
    if (emergencyStopped || cooldownSec > 0 || sentThisBatch >= DM_MAX_PER_BATCH) return;
    const next = koc.reminderCount + 1;
    copy(buildFollowUpDmDraft(koc), `tin nhắc (${next}/2) cho ${koc.name}`);
    onUpdateKoc(
      koc.id,
      { reminderCount: next, reminderDue: false, updatedToday: true },
      `Bước 1 · Nhắc ${koc.name} (${next}/2 · ≥45s)`
    );
    setSentThisBatch((c) => c + 1);
    setCooldownSec(DM_PACING_SECONDS);
  };

  const openConfirmEmailModal = (koc: KocRecord) => {
    setEmailModalKocId(koc.id);
    setEmailTo(koc.email || '');
    setEmailSubject(buildConfirmEmailSubject(koc));
    setEmailBody(buildConfirmEmailBody(koc));
  };

  const handleSubmitConfirmEmailForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailModalKoc) return;
    const cleanTo = emailTo.trim();
    if (!cleanTo || !cleanTo.includes('@')) {
      onNotify('Vui lòng nhập địa chỉ Email hợp lệ của KOC trước khi gửi.');
      return;
    }
    setSendingEmail(true);
    try {
      const updatedKoc: KocRecord = {
        ...emailModalKoc,
        email: cleanTo,
      };
      navigator.clipboard?.writeText(emailBody);
      const res = await sendConfirmEmailViaGas(updatedKoc, emailBody, emailSubject.trim());
      if (!res.ok && res.mode === 'gas_live') {
        onNotify(res.message);
        return;
      }
      onUpdateKoc(
        emailModalKoc.id,
        {
          email: cleanTo,
          mailStatus: 'Đã gửi - Chờ reply',
          updatedToday: true,
        },
        res.mode === 'gas_live'
          ? res.message
          : `Bước 2 · Đã gửi Confirm Email tới ${cleanTo} (Cột J → Đã gửi - Chờ reply)`
      );
      setEmailModalKocId(null);
    } catch (err) {
      onNotify(`Lỗi gửi email tự động: ${String(err)}`);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleGasScanGmail = async () => {
    setGasBusy(true);
    try {
      const res = await scanGmailRepliesViaGas();
      onNotify(res.message);
    } catch (err) {
      onNotify(`Lỗi quét Gmail: ${String(err)}`);
    } finally {
      setGasBusy(false);
    }
  };

  const openBookModal = (koc: KocRecord) => {
    setBookModalKocId(koc.id);
    setBookBranch(koc.branch);
    setBookDate(koc.visitDate || '2027-01-03');
    setBookTime(koc.visitTime || '14:30');
    setBookEmail(koc.email || '');
    setBookPhone(koc.phone || '');
    setBookRaw(koc.agreedRawSource);
  };

  const submitBook = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookKoc) return;
    if (isBranchPausedForNewBooking(bookBranch)) {
      onNotify('Seattle/Kent tạm ngưng booking mới từ 16/12/2026 — chọn Garden Grove hoặc Fountain Valley.');
      return;
    }
    const nextOffer = getBranchOffer(bookBranch);
    onBookKoc(bookKoc.id, {
      branch: bookBranch,
      offer: nextOffer,
      visitDate: bookDate,
      visitTime: bookTime,
      email: bookEmail,
      phone: bookPhone,
      agreedRawSource: bookRaw,
      notes: bookKoc.notes || '',
    });
    const previewBookedKoc: KocRecord = {
      ...bookKoc,
      isBooked: true,
      branch: bookBranch,
      offer: nextOffer,
      visitDate: bookDate,
      visitTime: bookTime,
      email: bookEmail,
      phone: bookPhone,
      agreedRawSource: bookRaw,
      portalLink: buildLivePortalUrl(bookKoc),
    };
    setBookModalKocId(null);
    onChangeStep(2);
    // Tự động mở luôn form mẫu Confirm Email đã điền sẵn thông tin vừa chốt!
    openConfirmEmailModal(previewBookedKoc);
  };

  const openCaptionAuditorFor = (koc: KocRecord) => {
    setAuditKocId(koc.id);
    setDraftCaption(buildDefaultSampleCaption(koc));
    setShowCaptionAuditor(true);
  };

  const handleSoloApprovePreview = (koc: KocRecord) => {
    if (!captionAudit) return;
    navigator.clipboard?.writeText(captionAudit.suggestedRevisionDm);
    onUpdateKoc(
      koc.id,
      {
        previewReceived: true,
        previewApproved: true,
        previewChecklist: {
          videoClearBright: true,
          foodDrinkVisible: true,
          branchCorrect: true,
          audioClear: true,
          fourTagsPresent: captionAudit.checks
            .filter((c) => c.id.startsWith('tag-'))
            .every((c) => c.passed),
          locationTagPresent: Boolean(
            captionAudit.checks.find((c) => c.id === 'location-mention')?.passed
          ),
          code15Valid30Days: captionAudit.checks
            .filter((c) => c.id.startsWith('code-'))
            .every((c) => c.passed),
        },
        updatedToday: true,
      },
      `Bước 3 · Thi đã chốt Preview đạt cho ${koc.name} & copy tin báo KOC đăng bài`
    );
  };

  const handleSoloRecollab = (koc: KocRecord) => {
    const rc = canRecollab(koc);
    if (!rc.eligible) {
      onNotify(rc.reason);
      return;
    }
    copy(
      `Hi ${koc.name}! 🌿 We loved your last reel for Mía & More ${koc.branch} and would love to invite you back for another hosted visit (${getBranchOffer(koc.branch)})! Let us know when you'd love to stop by 💚`,
      `DM mời Re-collab cho ${koc.name}`
    );
    onUpdateKoc(
      koc.id,
      { recollabDate: '30/12/2026', updatedToday: true },
      `Bước 5 · Thi đã gửi mời Re-collab cho ${koc.name}`
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 1 SINGLE CALM UTILITY ROW */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="tab-pills">
            {([2026, 2027] as ActiveYear[]).map((yr) => (
              <button
                key={yr}
                className={`tab-pill ${activeYear === yr ? 'active' : ''}`}
                onClick={() => onChangeYear(yr)}
              >
                {yr}
              </button>
            ))}
          </div>

          <div className="tab-pills">
            <button
              className={`tab-pill ${regionFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setRegionFilter('ALL')}
            >
              Tất cả
            </button>
            <button
              className={`tab-pill ${regionFilter === 'OC' ? 'active' : ''}`}
              onClick={() => setRegionFilter('OC')}
            >
              OC Active
            </button>
            <button
              className={`tab-pill ${regionFilter === 'SeattleKent' ? 'active' : ''}`}
              onClick={() => setRegionFilter('SeattleKent')}
            >
              Seattle / Kent
            </button>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-muted)',
              cursor: 'pointer',
              marginLeft: 4,
            }}
          >
            <input
              type="checkbox"
              checked={showArchive}
              onChange={(e) => setShowArchive(e.target.checked)}
              style={{ accentColor: '#2e5a42' }}
            />
            Hiện lưu trữ T9–T10
          </label>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            className="btn btn-sm"
            disabled={gasBusy}
            onClick={handleGasSyncAll}
            title={
              gasLive
                ? 'Đang kết nối Live Google Sheets'
                : 'Chế độ Local — deploy gas/Code.gs để đồng bộ trực tiếp Sheet'
            }
          >
            <RefreshCw size={13} /> {gasLive ? 'Đồng bộ Sheet (Live)' : 'Đồng bộ Sheet'}
          </button>
          <button className="btn btn-sm" onClick={onOpenScorer}>
            <Calculator size={13} /> + Chấm KOC lẻ
          </button>
        </div>
      </div>

      {/* CLEAN 5-STEP HORIZONTAL STEPPER */}
      <div className="flow-stepper">
        {STEPS.map((st) => {
          const active = st.id === activeStep;
          return (
            <button
              key={st.id}
              className={`flow-step-btn ${active ? 'active' : ''}`}
              onClick={() => onChangeStep(st.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <span className="flow-step-num">{st.num}</span>
                <span className="flow-step-count tabular">{stepCounts[st.id]}</span>
              </div>
              <div className="flow-step-title">{st.title}</div>
              <div className="flow-step-sub">{st.hint}</div>
            </button>
          );
        })}
      </div>

      {/* COMPACT, STAGE-SPECIFIC ACTION BAR (1 CLEAN CARD PER STEP) */}

      {/* BƯỚC 1 ACTION BAR: ① Lấy Sheet ≥75đ → ② Gửi DM ≥45s */}
      {activeStep === 1 && (
        <div className="card" style={{ padding: '14px 18px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary btn-sm"
                disabled={gasBusy}
                onClick={handlePullQualifiedFromSheet}
              >
                <FileSpreadsheet size={14} />{' '}
                {gasLive ? '① Kéo KOC ≥75đ từ Sheet' : '① Dán KOC ≥75đ từ Sheet'}
              </button>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  paddingLeft: 12,
                  borderLeft: '1px solid var(--border)',
                  fontSize: 13,
                }}
              >
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>② Nhịp DM ≥45s:</span>
                <strong
                  className="tabular"
                  style={{
                    color: emergencyStopped
                      ? 'var(--red-text)'
                      : cooldownSec > 0
                        ? 'var(--amber-text)'
                        : 'var(--green-text)',
                  }}
                >
                  {emergencyStopped
                    ? 'ĐÃ DỪNG'
                    : cooldownSec > 0
                      ? `00:${String(cooldownSec).padStart(2, '0')}`
                      : 'Sẵn sàng'}
                </strong>
                <span className="tabular" style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                  · {sentThisBatch}/{DM_MAX_PER_BATCH} DM
                </span>
                <code style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  @collab.invite.bymiaandmore
                </code>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                className="btn btn-sm"
                onClick={() => setShowSkillDrawer((s) => !s)}
              >
                <Terminal size={13} /> {showSkillDrawer ? 'Ẩn lệnh AI' : 'Lệnh AI gửi DM'}
              </button>
              <a className="btn btn-sm" href={MIA_LINKS.leadOcTab} target="_blank" rel="noreferrer">
                Sheet <ExternalLink size={11} />
              </a>
              {emergencyStopped ? (
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    setEmergencyStopped(false);
                    onNotify('Đã mở lại nhịp gửi DM.');
                  }}
                >
                  <Play size={12} /> Mở lại
                </button>
              ) : (
                <button
                  className="btn btn-danger btn-sm"
                  onClick={() => {
                    setEmergencyStopped(true);
                    setCooldownSec(0);
                    onNotify('Đã dừng khẩn cấp nhịp gửi DM (CAPTCHA / Action Blocked).');
                  }}
                >
                  <Square size={12} /> Dừng khẩn cấp (CAPTCHA)
                </button>
              )}
            </div>
          </div>

          {lastImportReport && (
            <div
              style={{
                marginTop: 10,
                padding: '8px 11px',
                borderRadius: 9,
                background: 'var(--green-bg)',
                color: 'var(--green-text)',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
              {lastImportReport}
            </div>
          )}

          {showSheetPaste && (
            <div
              className="card-subtle"
              style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                  Dán các dòng từ Lead Sheet (Ctrl+C → Ctrl+V) — máy tự lấy KOC OC ≥75đ &amp; bỏ KOC &lt;75đ:
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="btn btn-sm" onClick={() => setSheetPasteText(SAMPLE_SHEET_PASTE)}>
                    Dán thử 4 dòng mẫu
                  </button>
                  <button className="btn btn-sm" onClick={() => setShowSheetPaste(false)}>
                    <X size={12} />
                  </button>
                </div>
              </div>
              <textarea
                className="textarea"
                style={{ minHeight: 96, fontFamily: 'monospace', fontSize: 12 }}
                value={sheetPasteText}
                onChange={(e) => setSheetPasteText(e.target.value)}
                placeholder={'Name\tHandle\tFollowers\tBranch\tScore\nJenny Bui\t@jennybui.oceats\t3150\tGarden Grove\t88'}
              />
              <div>
                <button className="btn btn-primary btn-sm" onClick={handleRunPasteImport}>
                  <Zap size={13} /> Tự lọc ≥{SHEET_QUALIFY_THRESHOLD}đ &amp; Thêm vào danh sách mời
                </button>
              </div>
            </div>
          )}

          {showSkillDrawer && (
            <div className="card-subtle" style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700 }}>
                  Lệnh dán sang Antigravity / Claude Code để tự chạy Chrome gửi DM ≥45s:
                </span>
                <div className="tab-pills">
                  <button
                    className={`tab-pill ${skillType === '$oc-invite-collab' ? 'active' : ''}`}
                    onClick={() => setSkillType('$oc-invite-collab')}
                  >
                    $oc-invite-collab ({radar.readyForDmBatch.length})
                  </button>
                  <button
                    className={`tab-pill ${skillType === '$instagram-kol-status-tracking' ? 'active' : ''}`}
                    onClick={() => setSkillType('$instagram-kol-status-tracking')}
                  >
                    Tracking Reply ({radar.dueForFollowUpReminder.length})
                  </button>
                </div>
              </div>
              <div className="code-block" style={{ marginBottom: 8 }}>
                {skillPromptText}
              </div>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => copy(skillPromptText, `lệnh ${skillType}`)}
              >
                <Copy size={13} /> Copy lệnh chạy AI
              </button>
            </div>
          )}
        </div>
      )}

      {/* BƯỚC 2 ACTION BAR: Gửi Confirm Email & Báo Store (Thi tự làm trực tiếp) */}
      {activeStep === 2 && (
        <div
          className="card"
          style={{
            padding: '13px 18px',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            <strong style={{ color: 'var(--text-primary)' }}>Luồng chốt lịch:</strong> Gửi Email (từ{' '}
            <code>booking.miaandmore@gmail.com</code> kèm Link Portal) → KOC reply thành{' '}
            <strong>CONFIRMED</strong> → Copy báo Store.
          </div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={radar.needConfirmEmail.length === 0}
              onClick={() => {
                if (radar.needConfirmEmail[0]) {
                  openConfirmEmailModal(radar.needConfirmEmail[0]);
                }
              }}
            >
              <Send size={13} /> Mở form gửi Confirm Email ({radar.needConfirmEmail.length})
            </button>
            <button className="btn btn-sm" disabled={gasBusy} onClick={handleGasScanGmail}>
              <Mail size={13} /> Quét Gmail Reply
            </button>
            <button
              className="btn btn-sm"
              disabled={radar.confirmedNeedStoreNotice.length === 0}
              onClick={() => {
                const combined = radar.confirmedNeedStoreNotice
                  .map((k) => buildStoreNoticeText(k))
                  .join('\n\n---\n\n');
                copy(combined, `tin báo Store (${radar.confirmedNeedStoreNotice.length} KOC)`);
              }}
            >
              <Copy size={13} /> Copy gộp Báo Store ({radar.confirmedNeedStoreNotice.length})
            </button>
          </div>
        </div>
      )}

      {/* BƯỚC 3 ACTION BAR: Hỏi thăm (+2d), Nhắc quá hạn (>7d) & Soi Caption 4 Tags (Thi tự chốt) */}
      {activeStep === 3 && (
        <div className="card" style={{ padding: '14px 18px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13.5 }}>Hậu ghé quán &amp; Soi Caption 4 Tags</strong>
              {radar.overdue7Days.length > 0 && (
                <span className="badge badge-red tabular">{radar.overdue7Days.length} quá hạn &gt;7d</span>
              )}
              {radar.due2DayFollowUp.length > 0 && (
                <span className="badge badge-amber tabular">{radar.due2DayFollowUp.length} hỏi thăm +2d</span>
              )}
            </div>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  if (!showCaptionAuditor && selectedAuditKoc && !draftCaption) {
                    setDraftCaption(buildDefaultSampleCaption(selectedAuditKoc));
                  }
                  setShowCaptionAuditor((s) => !s);
                }}
              >
                <Sparkles size={13} />{' '}
                {showCaptionAuditor ? 'Ẩn máy Soi 4 Tags' : 'Soi Caption 4 Tags'}
              </button>
              <button
                className="btn btn-sm"
                disabled={radar.due2DayFollowUp.length === 0}
                onClick={() => {
                  const combined = radar.due2DayFollowUp
                    .map((k) => `--- ${k.name} (${k.handle}) ---\n${buildPostVisitCheckInDm(k)}`)
                    .join('\n\n');
                  copy(combined, `tin hỏi thăm +2d (${radar.due2DayFollowUp.length} KOC)`);
                }}
              >
                <MessageCircle size={13} /> Copy hỏi thăm +2d ({radar.due2DayFollowUp.length})
              </button>
              <button
                className="btn btn-sm"
                disabled={radar.overdue7Days.length === 0}
                onClick={() => {
                  const combined = radar.overdue7Days
                    .map((k) => `--- ${k.name} (${k.handle}) ---\n${buildOverduePostDm(k, daysSinceVisit(k.visitDate))}`)
                    .join('\n\n');
                  copy(combined, `tin nhắc quá hạn (${radar.overdue7Days.length} KOC)`);
                }}
              >
                <Bell size={13} /> Copy nhắc quá hạn ({radar.overdue7Days.length})
              </button>
            </div>
          </div>

          {showCaptionAuditor && (
            <div className="grid-2" style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
              <div>
                <div style={{ marginBottom: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    KOC đang kiểm tra Preview
                  </label>
                  <select
                    className="select"
                    value={selectedAuditKoc?.id || ''}
                    onChange={(e) => {
                      const next = bookedActiveKocs.find((k) => k.id === e.target.value) || null;
                      setAuditKocId(e.target.value);
                      setDraftCaption(buildDefaultSampleCaption(next));
                    }}
                  >
                    {bookedActiveKocs.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({k.branch}
                        {k.discountCode ? ` · Code ${k.discountCode}` : ''})
                      </option>
                    ))}
                  </select>
                </div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Dán Caption KOC gửi trước khi đăng
                </label>
                <textarea
                  className="textarea"
                  style={{ minHeight: 140 }}
                  value={effectiveCaptionText}
                  onChange={(e) => setDraftCaption(e.target.value)}
                  placeholder="Dán nguyên văn caption KOC gửi qua DM..."
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong style={{ fontSize: 13.5 }}>Kết quả kiểm tra 4 Tags &amp; Chi nhánh</strong>
                  {captionAudit && (
                    <span className={`badge ${captionAudit.passedAllRequired ? 'badge-green' : 'badge-red'}`}>
                      {captionAudit.passedAllRequired
                        ? '✓ Đạt 100% — Cho đăng ngay'
                        : `Thiếu ${captionAudit.missingLabels.length} mục`}
                    </span>
                  )}
                </div>
                {captionAudit && (
                  <>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 10 }}>
                      {captionAudit.checks.map((c) => (
                        <div
                          key={c.id}
                          style={{
                            padding: '6px 10px',
                            borderRadius: 8,
                            background: 'var(--bg-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            fontSize: 12.5,
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>{c.label}</span>
                          <span style={{ fontWeight: 700, color: c.passed ? 'var(--green-text)' : 'var(--red-text)' }}>
                            {c.passed ? '✓ Có' : '✕ Thiếu'}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="code-block" style={{ marginBottom: 10, fontSize: 12 }}>
                      {captionAudit.suggestedRevisionDm}
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => copy(captionAudit.suggestedRevisionDm, 'tin nhắn gửi KOC')}
                      >
                        <Copy size={12} /> Copy tin gửi KOC
                      </button>
                      {selectedAuditKoc && (
                        <button
                          className="btn btn-primary btn-sm"
                          onClick={() => handleSoloApprovePreview(selectedAuditKoc)}
                        >
                          <CheckCircle2 size={13} /> Xác nhận Preview đạt &amp; Cho KOC đăng
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* BƯỚC 4 ACTION BAR: Thu Raw Source (Cột R = TRUE) + Link Portal */}
      {activeStep === 4 && (
        <div className="card" style={{ padding: '13px 18px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Chỉ thu Raw cho ca Cột R = TRUE:</strong>{' '}
              Copy hoặc mở Link Portal riêng từng KOC (<code>?k=O-xxxx</code>) để KOC tự tải clip gốc thẳng lên Drive theo thư mục{' '}
              <code>YYYYMMDD - user_ig - chi nhánh</code>.
            </div>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary btn-sm"
                disabled={radar.rawEligiblePending.length === 0}
                onClick={() => {
                  const combined = radar.rawEligiblePending
                    .map((k) => `--- ${k.name} (${k.handle}) ---\n${buildRawSourcePortalDm(k)}`)
                    .join('\n\n');
                  copy(combined, `DM nhắc Raw kèm Link Portal (${radar.rawEligiblePending.length} KOC)`);
                }}
              >
                <Copy size={13} /> Copy gộp DM nhắc Raw + Portal ({radar.rawEligiblePending.length})
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setShowPortalLauncher((s) => !s)}
              >
                <Link2 size={13} /> {showPortalLauncher ? 'Ẩn tất cả Link Portal' : 'Tất cả Link Portal (?k=...)'}
              </button>
            </div>
          </div>

          {showPortalLauncher && (
            <div className="grid-2" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              {bookedActiveKocs.slice(0, 6).map((k) => {
                const code = k.kocCode || k.id;
                const liveUrl = buildLivePortalUrl(k);
                return (
                  <div
                    key={k.id}
                    className="card-subtle"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 12px' }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>
                        {k.name} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>· {code}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {k.agreedRawSource ? '✓ Cột R = TRUE (Mở up Raw)' : 'Khóa up Raw (Cột R = FALSE)'} · <code>{liveUrl}</code>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => copy(liveUrl, `Link Portal ${k.name}`)}
                      >
                        <Copy size={11} /> Copy
                      </button>
                      <button className="btn btn-primary btn-sm" onClick={() => onPreviewKocPortal(code)}>
                        Mở <ExternalLink size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* BƯỚC 5 ACTION BAR: Báo cáo Ngày Trello, KOC Portal & 3 Cron GAS */}
      {activeStep === 5 && (
        <div className="card" style={{ padding: '13px 18px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
            }}
          >
            <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Hoàn tất &amp; Báo cáo cuối ngày:</strong>{' '}
              Thu Screenshot mốc 7 ngày, copy Báo cáo Trello 5 phần và đồng bộ Báo cáo Tháng cho Sếp.
            </div>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => copy(dailyTrelloText, 'Báo cáo Ngày Trello 5 phần')}
              >
                <Copy size={13} /> Copy Trello 5 phần
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setShowPortalLauncher((s) => !s)}
              >
                <Link2 size={13} /> {showPortalLauncher ? 'Ẩn Portal' : 'Xem thử Portal (?k=...)'}
              </button>
              <button
                className="btn btn-sm"
                onClick={() => setShowGasCronPanel((s) => !s)}
              >
                <ShieldAlert size={13} /> {showGasCronPanel ? 'Ẩn Cron GAS' : '3 Lịch Cron GAS'}
              </button>
              {onOpenMonthlyReport && (
                <button className="btn btn-lime btn-sm" onClick={onOpenMonthlyReport}>
                  <FileSpreadsheet size={13} /> Báo cáo Tháng (Sếp)
                </button>
              )}
            </div>
          </div>

          {showPortalLauncher && (
            <div className="grid-2" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              {bookedActiveKocs.slice(0, 6).map((k) => {
                const code = k.kocCode || k.id;
                return (
                  <div
                    key={k.id}
                    className="card-subtle"
                    style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '8px 12px' }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>
                        {k.name} <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>· {code}</span>
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {k.branch} · {k.agreedRawSource ? 'Cột R = TRUE (Mở up Raw)' : 'Cột R = FALSE (Ẩn up Raw)'}
                      </div>
                    </div>
                    <button className="btn btn-primary btn-sm" onClick={() => onPreviewKocPortal(code)}>
                      Mở Portal <ExternalLink size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {showGasCronPanel && (
            <div className="grid-3" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              {[
                {
                  cron: 'Mỗi 15 phút',
                  fn: 'cronCheckConfirmationReplies()',
                  desc: 'Tự quét Gmail phát hiện KOC reply xác nhận → đổi Cột J = CONFIRMED.',
                },
                {
                  cron: '09:00 Hằng ngày',
                  fn: 'cronMorningRadarAndOverdue()',
                  desc: 'Gửi email tổng hợp nhắc +2d, quá hạn >7d, SS mốc 7d & Raw Cột R.',
                },
                {
                  cron: '18:00 Hằng ngày',
                  fn: 'cronEndOfDayTrelloDigest()',
                  desc: 'Tự tạo bản nháp Báo cáo Ngày Trello 5 phần gửi vào inbox cuối ca.',
                },
              ].map((tr) => (
                <div key={tr.fn} className="card-subtle" style={{ padding: '10px 12px' }}>
                  <span className="badge badge-green" style={{ marginBottom: 5 }}>{tr.cron}</span>
                  <div><code style={{ fontSize: 11.5, fontWeight: 700 }}>{tr.fn}</code></div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>{tr.desc}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CLEAN, BREATHABLE KOC TABLE */}
      <div className="card" style={{ padding: '4px 0' }}>
        {currentItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '42px 20px', color: 'var(--text-muted)' }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>
              Không có KOC nào đang chờ ở Bước {activeStep}.
            </div>
            <div style={{ fontSize: 12.5 }}>
              {activeStep === 1
                ? 'Bấm "① Dán KOC ≥75đ từ Sheet" ở trên để kéo danh sách KOC mới vào mời.'
                : activeStep === 4
                  ? 'Tất cả các ca Cột R = TRUE đã thu đủ Raw hoặc đang hoàn tất ở Bước 3.'
                  : 'Chọn bước khác trên thanh 5 bước phía trên để tiếp tục.'}
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ paddingLeft: 20 }}>KOC &amp; Chi nhánh</th>
                  <th>
                    {activeStep === 1
                      ? 'Điểm Sheet & Trạng thái'
                      : activeStep === 2
                        ? 'Lịch ghé & Tiến độ Email → Store'
                        : activeStep === 3
                          ? 'Tiến độ sau ghé & Post Link'
                          : activeStep === 4
                            ? 'Link KOC Portal & Thư mục Drive (Cột R = TRUE)'
                            : 'Hiệu suất bài Air'}
                  </th>
                  {activeStep === 5 && <th>Raw &amp; Mốc 7 ngày</th>}
                  <th style={{ paddingRight: 20, textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {currentItems.map((koc) => {
                  const overdue = isOverduePost(koc);
                  const elapsed = daysSinceVisit(koc.visitDate);
                  const pausedBranch = isBranchPausedForNewBooking(koc.branch);
                  const rawAllowed = canRequestRawSource(koc);
                  const shot7d = needs7DayPerformanceShot(koc);
                  const recollabCheck = canRecollab(koc);
                  const erInfo = computeER(koc);

                  return (
                    <tr key={koc.id}>
                      {/* Column 1: Clean Identity — NO repetitive warning pills */}
                      <td style={{ paddingLeft: 20 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <strong style={{ fontSize: 14 }}>{koc.name}</strong>
                          {koc.kocCode && (
                            <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)' }} className="tabular">
                              {koc.kocCode}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                          {koc.handle} · <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{koc.branch}</span>
                          {activeStep <= 2 ? ` · ${koc.offer}` : ''}
                        </div>
                      </td>

                      {/* Column 2: Clean Primary Status (Max 1 badge per cell!) */}
                      <td>
                        {activeStep === 1 && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <strong className="tabular" style={{ fontSize: 13.5 }}>
                              {koc.score !== undefined ? `${koc.score}đ` : '—'}
                            </strong>
                            {!koc.dateInvited ? (
                              <span className="badge badge-green">Sẵn sàng mời</span>
                            ) : (
                              <span className="badge badge-blue tabular">
                                Đã mời {koc.dateInvited} · Nhắc {koc.reminderCount}/2
                              </span>
                            )}
                          </div>
                        )}

                        {activeStep === 2 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                              📅 {koc.visitDate || 'TBD'} {koc.visitTime ? `· ${koc.visitTime}` : ''}
                              {koc.portalOpenedAt && (
                                <span style={{ marginLeft: 8, fontSize: 11.5, color: 'var(--green-text)' }}>
                                  ✓ Đã mở Portal
                                </span>
                              )}
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span
                                className={`badge ${
                                  koc.mailStatus === 'CONFIRMED'
                                    ? 'badge-green'
                                    : koc.mailStatus === 'Đã gửi - Chờ reply'
                                      ? 'badge-amber'
                                      : 'badge-gray'
                                }`}
                              >
                                Mail: {koc.mailStatus}
                              </span>
                              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>→</span>
                              <span className={`badge ${koc.storeStatus === 'Đã báo' ? 'badge-green' : 'badge-gray'}`}>
                                Store: {koc.storeStatus}
                              </span>
                            </div>
                          </div>
                        )}

                        {activeStep === 3 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              {!koc.postLink && overdue ? (
                                <span className="badge badge-red">
                                  <AlertTriangle size={11} /> Quá hạn {elapsed} ngày chưa Air
                                </span>
                              ) : !koc.postLink && elapsed !== null && elapsed >= 2 ? (
                                <span className="badge badge-amber">
                                  Ghé {elapsed} ngày trước · Chờ Preview
                                </span>
                              ) : koc.postLink ? (
                                <span className="badge badge-green">✓ Đã Air · Chưa lưu Video Drive</span>
                              ) : (
                                <span className="badge badge-gray">Ngày ghé: {koc.visitDate || 'TBD'}</span>
                              )}
                              <span style={{ fontSize: 12, color: koc.previewApproved ? 'var(--green-text)' : 'var(--text-muted)', fontWeight: 600 }}>
                                {koc.previewApproved ? '✓ Preview đạt' : 'Chưa chốt Preview'}
                              </span>
                            </div>

                            {!koc.postLink && (
                              <div style={{ display: 'flex', gap: 6, maxWidth: 420 }}>
                                <input
                                  className="input"
                                  style={{ padding: '5px 9px', fontSize: 12 }}
                                  value={postInputs[koc.id] ?? ''}
                                  onChange={(e) =>
                                    setPostInputs((p) => ({ ...p, [koc.id]: e.target.value }))
                                  }
                                  placeholder="Dán link Reel / Post khi KOC lên bài..."
                                />
                                <button
                                  className="btn btn-sm"
                                  onClick={() => {
                                    const val = (postInputs[koc.id] ?? '').trim();
                                    if (!val) return;
                                    const airDate = koc.airDate || '2026-12-30';
                                    onUpdateKoc(
                                      koc.id,
                                      {
                                        postLink: val,
                                        airDate,
                                        airMonth: deriveMonthFromIsoDate(airDate) || koc.airMonth,
                                        updatedToday: true,
                                      },
                                      `Bước 3 · Đã lưu Post Link cho ${koc.name}`
                                    );
                                  }}
                                >
                                  Lưu Link
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {activeStep === 4 && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <code
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: 'var(--brand-forest)',
                                  background: 'var(--green-bg)',
                                  padding: '3px 8px',
                                  borderRadius: 6,
                                }}
                              >
                                {buildLivePortalUrl(koc)}
                              </code>
                              <button
                                className="btn btn-sm"
                                style={{ padding: '3px 8px', fontSize: 11.5 }}
                                onClick={() => copy(buildLivePortalUrl(koc), `Link Portal ${koc.name}`)}
                              >
                                <Copy size={11} /> Copy Link
                              </button>
                            </div>
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                              Thư mục Drive: <code>{buildRawFolderName(koc)}</code>
                              {!koc.videoAirSaved && (
                                <span style={{ marginLeft: 8, color: 'var(--amber-text)', fontWeight: 600 }}>
                                  · Chưa lưu Video Air
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        {activeStep === 5 && (
                          <div>
                            <div className="tabular" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                              {koc.views !== undefined ? `${koc.views.toLocaleString()} views` : 'Chưa có views'}
                              <span style={{ fontWeight: 600, color: 'var(--brand-forest)', marginLeft: 8 }}>
                                {erInfo.erPct !== null
                                  ? `ER ${erInfo.erPct}%`
                                  : koc.likes === 'x'
                                    ? 'Ẩn like (x)'
                                    : ''}
                              </span>
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                              Air: {koc.airDate || '—'}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Column 3 (Bước 5 only): Clean Raw & SS 7d without badge soup */}
                      {activeStep === 5 && (
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                            <span
                              style={{
                                fontSize: 12.5,
                                fontWeight: 600,
                                color: koc.returnedRawSource ? 'var(--green-text)' : 'var(--text-muted)',
                              }}
                            >
                              {koc.returnedRawSource ? '✓ Đã lưu Raw' : 'Không thu Raw'}
                            </span>
                            <button
                              className={`btn btn-sm ${koc.performanceScreenshot7d ? 'btn-primary' : ''}`}
                              style={{ padding: '4px 9px', fontSize: 11.5 }}
                              onClick={() =>
                                onUpdateKoc(
                                  koc.id,
                                  { performanceScreenshot7d: !koc.performanceScreenshot7d },
                                  `Bước 5 · ${koc.name}: Screenshot 7d → ${!koc.performanceScreenshot7d ? 'Đã thu' : 'Chưa thu'}`
                                )
                              }
                            >
                              <Camera size={11} />{' '}
                              {koc.performanceScreenshot7d ? '✓ SS 7d' : shot7d.due ? 'Thu SS 7d!' : 'SS 7d'}
                            </button>
                          </div>
                        </td>
                      )}

                      {/* Last Column: Focused Actions — ONLY relevant buttons! */}
                      <td style={{ paddingRight: 20, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                          {activeStep === 1 && !koc.dateInvited && (
                            <>
                              <a className="btn btn-sm" href={koc.profileUrl} target="_blank" rel="noreferrer">
                                IG <ExternalLink size={11} />
                              </a>
                              <button
                                className="btn btn-primary btn-sm"
                                disabled={
                                  pausedBranch ||
                                  emergencyStopped ||
                                  cooldownSec > 0 ||
                                  sentThisBatch >= DM_MAX_PER_BATCH
                                }
                                onClick={() => handleSendPacedDm(koc)}
                              >
                                {cooldownSec > 0 ? <Clock size={12} /> : <Send size={12} />}{' '}
                                {cooldownSec > 0 ? `Chờ ${cooldownSec}s` : 'Mời DM (≥45s)'}
                              </button>
                            </>
                          )}

                          {activeStep === 1 && koc.dateInvited && (
                            <>
                              <button
                                className="btn btn-sm"
                                disabled={
                                  pausedBranch ||
                                  koc.reminderCount >= 2 ||
                                  emergencyStopped ||
                                  cooldownSec > 0
                                }
                                onClick={() => handleSendPacedFollowUp(koc)}
                              >
                                <Bell size={12} /> Nhắc ({koc.reminderCount}/2)
                              </button>
                              <button
                                className="btn btn-primary btn-sm"
                                disabled={pausedBranch}
                                onClick={() => openBookModal(koc)}
                              >
                                Chốt lịch →
                              </button>
                            </>
                          )}

                          {activeStep === 2 && (
                            <>
                              {koc.mailStatus === 'Chưa gửi' && (
                                <button
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openConfirmEmailModal(koc)}
                                >
                                  <Mail size={12} /> Gửi Confirm Email
                                </button>
                              )}
                              {koc.mailStatus === 'Đã gửi - Chờ reply' && (
                                <>
                                  <button
                                    className="btn btn-sm"
                                    onClick={() => openConfirmEmailModal(koc)}
                                  >
                                    <Mail size={12} /> Xem / Gửi lại
                                  </button>
                                  <button
                                    className="btn btn-primary btn-sm"
                                    onClick={() =>
                                      onUpdateKoc(
                                        koc.id,
                                        { mailStatus: 'CONFIRMED', updatedToday: true },
                                        `Bước 2 · ${koc.name} đã reply Email → CONFIRMED`
                                      )
                                    }
                                  >
                                    <CheckCircle2 size={12} /> Xác nhận CONFIRMED
                                  </button>
                                </>
                              )}
                              {koc.mailStatus === 'CONFIRMED' && (
                                <button
                                  className="btn btn-primary btn-sm"
                                  onClick={() => {
                                    copy(buildStoreNoticeText(koc), `tin báo Store ${koc.branch}`);
                                    onUpdateKoc(
                                      koc.id,
                                      { storeStatus: 'Đã báo', updatedToday: true },
                                      `Bước 2 · Đã copy tin Báo Store cho ${koc.name}`
                                    );
                                  }}
                                >
                                  <Store size={12} /> Copy Báo Store
                                </button>
                              )}
                              <button
                                className="btn btn-sm"
                                onClick={() => onPreviewKocPortal(koc.kocCode || koc.id)}
                              >
                                Portal
                              </button>
                            </>
                          )}

                          {activeStep === 3 && (
                            <>
                              {!koc.postLink && overdue && (
                                <button
                                  className="btn btn-danger btn-sm"
                                  onClick={() => {
                                    copy(buildOverduePostDm(koc, elapsed), `DM nhắc quá hạn ${koc.name}`);
                                    onUpdateKoc(koc.id, { dmReminded: true, updatedToday: true });
                                  }}
                                >
                                  <Bell size={12} /> Nhắc quá hạn
                                </button>
                              )}
                              {!koc.postLink && !overdue && elapsed !== null && elapsed >= 2 && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() => {
                                    copy(buildPostVisitCheckInDm(koc), `DM hỏi thăm ${koc.name}`);
                                    onUpdateKoc(koc.id, { dmReminded: true, updatedToday: true });
                                  }}
                                >
                                  <MessageCircle size={12} /> Hỏi thăm (+{elapsed}d)
                                </button>
                              )}
                              <button
                                className="btn btn-sm"
                                onClick={() => openCaptionAuditorFor(koc)}
                              >
                                <Sparkles size={12} /> Soi 4 Tags
                              </button>
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() =>
                                  onUpdateKoc(
                                    koc.id,
                                    { videoAirSaved: !koc.videoAirSaved, updatedToday: true },
                                    `Bước 3 · ${koc.name}: ${!koc.videoAirSaved ? 'Đã lưu Kho Video Air' : 'Bỏ lưu Video Air'}`
                                  )
                                }
                              >
                                <Video size={12} /> {koc.videoAirSaved ? '✓ Video Air' : 'Lưu Video Air'}
                              </button>
                            </>
                          )}

                          {activeStep === 4 && rawAllowed && (
                            <>
                              {!koc.videoAirSaved && (
                                <button
                                  className="btn btn-sm"
                                  onClick={() =>
                                    onUpdateKoc(
                                      koc.id,
                                      { videoAirSaved: true, updatedToday: true },
                                      `Bước 4 · Đã lưu Kho Video Air cho ${koc.name}`
                                    )
                                  }
                                >
                                  <Video size={12} /> Lưu Air
                                </button>
                              )}
                              <button
                                className="btn btn-sm"
                                onClick={() =>
                                  copy(buildRawSourcePortalDm(koc), `DM nhắc Raw + Link Portal cho ${koc.name}`)
                                }
                              >
                                <Copy size={12} /> Nhắc Raw (+Portal)
                              </button>
                              <button
                                className="btn btn-sm"
                                onClick={() => onPreviewKocPortal(koc.kocCode || koc.id)}
                              >
                                <Link2 size={12} /> Mở Portal
                              </button>
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() =>
                                  onUpdateKoc(
                                    koc.id,
                                    {
                                      returnedRawSource: true,
                                      videoAirSaved: true,
                                      contentStorage: 'Đã lưu kho',
                                      stage: 'completed',
                                      updatedToday: true,
                                    },
                                    `Bước 4 · Đã lưu Raw "${buildRawFolderName(koc)}" → Chuyển Bước 5`
                                  )
                                }
                              >
                                <Film size={12} /> Đã lưu Raw
                              </button>
                            </>
                          )}

                          {activeStep === 5 && (
                            <>
                              {recollabCheck.eligible && (
                                <button
                                  className="btn btn-lime btn-sm"
                                  onClick={() => handleSoloRecollab(koc)}
                                >
                                  <RefreshCw size={12} /> Mời Re-collab
                                </button>
                              )}
                              <button
                                className="btn btn-sm"
                                onClick={() => onPreviewKocPortal(koc.kocCode || koc.id)}
                              >
                                Portal
                              </button>
                            </>
                          )}

                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              setDetailKocId(koc.id);
                              setDrawerTab(activeStep === 5 ? 'metrics' : 'info');
                            }}
                          >
                            Chi tiết
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* BƯỚC 1 QUIET COLLAPSIBLE FOOTER: KOC <75đ tự lọc bỏ (không chắn mặt Thi) */}
      {activeStep === 1 && step1FilteredOutKocs.length > 0 && (
        <div>
          <button
            className="btn btn-sm"
            onClick={() => setShowFilteredBelow((s) => !s)}
            style={{ color: 'var(--text-muted)' }}
          >
            {showFilteredBelow ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            Đã tự lọc bỏ {step1FilteredOutKocs.length} KOC chưa đạt ≥{SHEET_QUALIFY_THRESHOLD}đ từ Lead Sheet
          </button>

          {showFilteredBelow && (
            <div className="card" style={{ marginTop: 8, padding: '8px 0' }}>
              <div className="table-wrap">
                <table className="data-table">
                  <tbody>
                    {step1FilteredOutKocs.map((koc) => (
                      <tr key={koc.id}>
                        <td style={{ paddingLeft: 20 }}>
                          <strong style={{ fontSize: 13.5 }}>{koc.name}</strong>{' '}
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                            {koc.handle} · {koc.branch}
                          </span>
                        </td>
                        <td style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {koc.score !== undefined ? `${koc.score}/100đ (<75đ)` : 'Chưa chấm trên Sheet'} ·{' '}
                          {koc.followers.toLocaleString()} FL
                        </td>
                        <td style={{ paddingRight: 20, textAlign: 'right' }}>
                          <button
                            className="btn btn-sm"
                            onClick={() =>
                              onUpdateKoc(
                                koc.id,
                                {
                                  approvalStep: '4_approved' as LeadApprovalStep,
                                  stage: 'outbound',
                                  grade: gradeFromScore(koc.score ?? 75) as LeadGrade,
                                  updatedToday: true,
                                },
                                `Bước 1 · Đưa ngoại lệ ${koc.name} vào danh sách mời DM`
                              )
                            }
                          >
                            Đưa vào danh sách mời
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BƯỚC 5 COLLAPSIBLE TRELLO 5-PART REPORT */}
      {activeStep === 5 && (
        <div className="card">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginBottom: showTrelloBox ? 10 : 0,
            }}
          >
            <div>
              <strong style={{ fontSize: 14.5 }}>Báo cáo Ngày Trello (5 mục chuẩn)</strong>
              <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 8 }}>
                Tự dùng tên KOC tự nhiên, ẩn mã nội bộ
              </span>
            </div>
            <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ width: 82, padding: '4px 8px', fontSize: 12.5 }}
                value={trelloDate}
                onChange={(e) => setTrelloDate(e.target.value)}
                aria-label="Ngày báo cáo Trello"
              />
              <button
                className="btn btn-primary btn-sm"
                onClick={() => copy(dailyTrelloText, 'Báo cáo Ngày Trello 5 phần')}
              >
                <Copy size={12} /> Copy Trello
              </button>
              {onOpenReports && (
                <button className="btn btn-sm" onClick={onOpenReports}>
                  Báo cáo Tuần
                </button>
              )}
              <button className="btn btn-sm" onClick={() => setShowTrelloBox((s) => !s)}>
                {showTrelloBox ? 'Thu gọn' : 'Xem trước'}
              </button>
            </div>
          </div>
          {showTrelloBox && (
            <div className="code-block" style={{ maxHeight: 240, overflowY: 'auto', lineHeight: 1.65 }}>
              {dailyTrelloText}
            </div>
          )}
        </div>
      )}

      {/* SLIDE-OVER DETAIL DRAWER */}
      {detailKoc && (
        <div className="drawer-backdrop" onClick={() => setDetailKocId(null)}>
          <div className="drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>
                  {detailKoc.name}{' '}
                  {detailKoc.kocCode && <span className="badge badge-gray">{detailKoc.kocCode}</span>}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  {detailKoc.handle} · {detailKoc.branch} · {detailKoc.offer}
                </div>
              </div>
              <button className="btn btn-sm" onClick={() => setDetailKocId(null)}>
                <X size={15} />
              </button>
            </div>

            <div className="tab-pills" style={{ marginBottom: 14 }}>
              <button
                className={`tab-pill ${drawerTab === 'info' ? 'active' : ''}`}
                onClick={() => setDrawerTab('info')}
              >
                Hồ sơ &amp; Trạng thái
              </button>
              <button
                className={`tab-pill ${drawerTab === 'templates' ? 'active' : ''}`}
                onClick={() => setDrawerTab('templates')}
              >
                Mẫu tin DM / Email
              </button>
              <button
                className={`tab-pill ${drawerTab === 'metrics' ? 'active' : ''}`}
                onClick={() => setDrawerTab('metrics')}
              >
                Views · Likes · ER%
              </button>
            </div>

            {drawerTab === 'info' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="grid-2">
                  <div className="card-subtle">
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Followers &amp; Điểm</div>
                    <div style={{ fontWeight: 700, marginTop: 2 }}>
                      {detailKoc.followers.toLocaleString()} FL · {detailKoc.score ?? '—'}/100đ
                    </div>
                  </div>
                  <div className="card-subtle">
                    <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Trạng thái ghé quán</div>
                    <select
                      className="select"
                      style={{ marginTop: 4, padding: '4px 8px', fontSize: 12.5 }}
                      value={detailKoc.visitOutcome}
                      onChange={(e) =>
                        onUpdateKoc(
                          detailKoc.id,
                          { visitOutcome: e.target.value as VisitOutcome, updatedToday: true },
                          `Cập nhật trạng thái ghé ${detailKoc.name} → ${e.target.value}`
                        )
                      }
                    >
                      <option value="Chờ visit">Chờ visit</option>
                      <option value="Đã đến">Đã đến</option>
                      <option value="Hẹn lại">Hẹn lại</option>
                      <option value="Hủy">Hủy</option>
                    </select>
                  </div>
                </div>

                <div className="card-subtle">
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 4 }}>
                    Liên hệ &amp; KOC Portal
                  </div>
                  <div style={{ fontSize: 13 }}>
                    Email: <strong>{detailKoc.email || 'Chưa có'}</strong> · SĐT:{' '}
                    <strong>{detailKoc.phone || 'Chưa có'}</strong>
                  </div>
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-sm"
                      onClick={() => onPreviewKocPortal(detailKoc.kocCode || detailKoc.id)}
                    >
                      <Link2 size={12} /> Mở màn hình KOC Portal
                    </button>
                    <a
                      className="btn btn-sm"
                      href={detailKoc.profileUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Mở IG <ExternalLink size={12} />
                    </a>
                  </div>
                </div>

                <div className="card-subtle">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={detailKoc.agreedRawSource}
                      onChange={(e) =>
                        onUpdateKoc(
                          detailKoc.id,
                          {
                            agreedRawSource: e.target.checked,
                            contentStorage: e.target.checked ? 'Đang chờ raw' : 'Không trả raw',
                          },
                          `Cột R (${detailKoc.name}) → ${e.target.checked ? 'TRUE' : 'FALSE'}`
                        )
                      }
                    />
                    Thỏa thuận trả Raw Source (Cột R = {detailKoc.agreedRawSource ? 'TRUE' : 'FALSE'})
                  </label>
                </div>

                {detailKoc.notes && (
                  <div className="card-subtle" style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    <strong>Ghi chú:</strong> {detailKoc.notes}
                  </div>
                )}
              </div>
            )}

            {drawerTab === 'templates' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <strong style={{ fontSize: 13 }}>DM mời / Nhắc</strong>
                    <button
                      className="btn btn-sm"
                      onClick={() =>
                        copy(
                          detailKoc.dateInvited
                            ? buildFollowUpDmDraft(detailKoc)
                            : buildOutboundDmDraft(detailKoc),
                          'mẫu DM'
                        )
                      }
                    >
                      <Copy size={12} /> Copy
                    </button>
                  </div>
                  <div className="code-block">
                    {detailKoc.dateInvited
                      ? buildFollowUpDmDraft(detailKoc)
                      : buildOutboundDmDraft(detailKoc)}
                  </div>
                </div>

                {detailKoc.isBooked && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <strong style={{ fontSize: 13 }}>Confirmation Email</strong>
                      <button
                        className="btn btn-sm"
                        onClick={() => copy(buildConfirmEmailDraft(detailKoc), 'Confirmation Email')}
                      >
                        <Copy size={12} /> Copy
                      </button>
                    </div>
                    <div className="code-block">{buildConfirmEmailDraft(detailKoc)}</div>
                  </div>
                )}
              </div>
            )}

            {drawerTab === 'metrics' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="grid-2">
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Views</label>
                    <input
                      type="number"
                      className="input"
                      value={detailKoc.views ?? ''}
                      onChange={(e) =>
                        onUpdateKoc(detailKoc.id, {
                          views: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      Likes (nhập <code>x</code> nếu ẩn like)
                    </label>
                    <input
                      className="input"
                      value={
                        likesDrafts[detailKoc.id] ??
                        (detailKoc.likes === undefined ? '' : String(detailKoc.likes))
                      }
                      onChange={(e) => {
                        const raw = e.target.value;
                        setLikesDrafts((p) => ({ ...p, [detailKoc.id]: raw }));
                        const parsed = parseLikesInput(raw);
                        if (raw.trim() === '' || parsed !== undefined) {
                          onUpdateKoc(detailKoc.id, { likes: parsed });
                        }
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Comments</label>
                    <input
                      type="number"
                      className="input"
                      value={detailKoc.comments ?? ''}
                      onChange={(e) =>
                        onUpdateKoc(detailKoc.id, {
                          comments: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                      KOC Reply Cmt (1 tk = 1 lượt)
                    </label>
                    <input
                      type="number"
                      className="input"
                      value={detailKoc.kocReplyUniqueCount ?? ''}
                      onChange={(e) =>
                        onUpdateKoc(detailKoc.id, {
                          kocReplyUniqueCount: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>
                <div className="card-subtle" style={{ fontSize: 13 }}>
                  ER% tự động:{' '}
                  <strong>
                    {computeER(detailKoc).erPct !== null
                      ? `${computeER(detailKoc).erPct}%`
                      : detailKoc.likes === 'x'
                        ? 'Ẩn like (x — tách riêng khỏi ER trung bình)'
                        : 'Chưa đủ số liệu'}
                  </strong>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL FORM MẪU CONFIRM EMAIL (ĐIỀN SẴN & GỬI TỰ ĐỘNG QUA GMAIL) */}
      {emailModalKoc && (
        <div className="modal-backdrop" onClick={() => setEmailModalKocId(null)}>
          <div
            className="modal-box"
            style={{ maxWidth: 680 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                marginBottom: 14,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Mail size={18} color="var(--brand-forest)" />
                  <h3 style={{ margin: 0, fontSize: 16.5 }}>
                    Form mẫu Confirm Email — {emailModalKoc.name}
                  </h3>
                  <span className={`badge ${gasLive ? 'badge-green' : 'badge-gray'}`}>
                    {gasLive ? '● GAS Live · Gửi trực tiếp GmailApp' : '○ Local · Tự gửi khi deploy GAS'}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
                  Đã điền sẵn toàn bộ thông tin lịch ghé, Offer, 4 Tags &amp; Link KOC Portal — chỉ cần kiểm tra rồi bấm Gửi.
                </div>
              </div>
              <button className="btn btn-sm" onClick={() => setEmailModalKocId(null)}>
                <X size={15} />
              </button>
            </div>

            {/* Pre-filled Collaboration Summary Strip */}
            <div
              className="card-subtle"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: 10,
                padding: '10px 12px',
                marginBottom: 14,
                fontSize: 12,
              }}
            >
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Chi nhánh</div>
                <strong>{emailModalKoc.branch}</strong>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Ngày giờ ghé</div>
                <strong className="tabular">
                  {emailModalKoc.visitDate || 'TBD'} · {emailModalKoc.visitTime || ''}
                </strong>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Offer chuẩn</div>
                <strong>{emailModalKoc.offer}</strong>
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>Portal &amp; Raw</div>
                <strong>
                  {emailModalKoc.kocCode || 'Mới'} ·{' '}
                  {emailModalKoc.agreedRawSource ? 'Có Raw' : 'Không Raw'}
                </strong>
              </div>
            </div>

            <form
              onSubmit={handleSubmitConfirmEmailForm}
              style={{ display: 'flex', flexDirection: 'column', gap: 11 }}
            >
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Từ tài khoản cố định (From)
                  </label>
                  <input
                    className="input"
                    value="booking.miaandmore@gmail.com"
                    readOnly
                    style={{ background: 'var(--bg-subtle)', color: 'var(--text-secondary)', fontWeight: 600 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Gửi tới Email KOC (To) *
                  </label>
                  <input
                    type="email"
                    required
                    className="input"
                    value={emailTo}
                    onChange={(e) => setEmailTo(e.target.value)}
                    placeholder="creator@gmail.com"
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Tiêu đề Email (Subject)
                </label>
                <input
                  required
                  className="input"
                  value={emailSubject}
                  onChange={(e) => setEmailSubject(e.target.value)}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>
                    Nội dung Email (đã điền sẵn — có thể sửa nhanh nếu cần)
                  </label>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: '2px 8px', fontSize: 11.5 }}
                    onClick={() => {
                      setEmailSubject(buildConfirmEmailSubject(emailModalKoc));
                      setEmailBody(buildConfirmEmailBody(emailModalKoc));
                      onNotify('Đã đặt lại nội dung theo mẫu chuẩn Mía & More.');
                    }}
                  >
                    <RefreshCw size={11} /> Đặt lại mẫu chuẩn
                  </button>
                </div>
                <textarea
                  className="textarea"
                  style={{ minHeight: 230, lineHeight: 1.55, fontSize: 12.5 }}
                  value={emailBody}
                  onChange={(e) => setEmailBody(e.target.value)}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  marginTop: 4,
                }}
              >
                <a
                  className="btn btn-sm"
                  href={buildGmailComposeUrl(emailTo, emailSubject, emailBody)}
                  target="_blank"
                  rel="noreferrer"
                  title="Mở sẵn Gmail Web với đầy đủ người nhận, tiêu đề & nội dung"
                >
                  Mở sẵn trên Gmail Web <ExternalLink size={12} />
                </a>

                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setEmailModalKocId(null)}
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={sendingEmail}
                  >
                    <Send size={14} />{' '}
                    {sendingEmail ? 'Đang gửi Email...' : 'Gửi Email tự động'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CHỐT LỊCH (BƯỚC 1 → BƯỚC 2) */}
      {bookKoc && (
        <div className="modal-backdrop" onClick={() => setBookModalKocId(null)}>
          <div className="modal-box" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Chốt lịch hẹn — {bookKoc.name}</h3>
              <button className="btn btn-sm" onClick={() => setBookModalKocId(null)}>
                <X size={15} />
              </button>
            </div>
            <form onSubmit={submitBook} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              {isBranchPausedForNewBooking(bookBranch) && (
                <div
                  style={{
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: 'var(--amber-bg)',
                    color: 'var(--amber-text)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  Seattle/Kent đang tạm ngưng booking mới — hãy chọn Garden Grove hoặc Fountain Valley.
                </div>
              )}
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Chi nhánh</label>
                  <select
                    className="select"
                    value={bookBranch}
                    onChange={(e) => setBookBranch(e.target.value as BranchName)}
                  >
                    <option value="Garden Grove">Garden Grove (OC)</option>
                    <option value="Fountain Valley">Fountain Valley (OC)</option>
                    <option value="MLK Seattle">MLK Seattle (Tạm ngưng)</option>
                    <option value="Kent">Kent (Tạm ngưng)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Ngày ghé</label>
                  <input type="date" required className="input" value={bookDate} onChange={(e) => setBookDate(e.target.value)} />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Giờ ghé</label>
                  <input className="input" value={bookTime} onChange={(e) => setBookTime(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Số điện thoại</label>
                  <input className="input" value={bookPhone} onChange={(e) => setBookPhone(e.target.value)} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Email KOC</label>
                <input className="input" value={bookEmail} onChange={(e) => setBookEmail(e.target.value)} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={bookRaw} onChange={(e) => setBookRaw(e.target.checked)} />
                Có thỏa thuận trả Raw Source (Cột R = TRUE)
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setBookModalKocId(null)}>Hủy</button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isBranchPausedForNewBooking(bookBranch)}
                >
                  <Plus size={14} /> Chốt lịch &amp; Tạo Link Portal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
