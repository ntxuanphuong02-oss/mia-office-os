import {
  AppState,
  BookingStage,
  BranchName,
  ChatboxStatus,
  KocRecord,
  LeadApprovalStep,
  LeadGrade,
  LikesMetric,
  MailStatus,
  MonthlyKpiTargets,
  MonthlyPillar,
  MonthlyReportConfig,
  NavSection,
  NextMonthKpiItem,
  PreviewChecklist,
  RawStorageStatus,
  RedeemRecord,
  RegionKey,
  ScoreVerdict,
  StaffAssignmentItem,
  StoreStatus,
  VisitOutcome,
} from '../types/booking';
import { createDefaultMonthlyConfig } from './monthlyReport';
import { deriveMonthFromIsoDate, getBranchOffer, parseLikesInput } from './scoring';

const VALID_NAVS: NavSection[] = [
  'monthly_report',
  'overview',
  'flow',
  'calendar',
  'reports',
  'team',
];

export function normalizeBranchName(raw?: string): BranchName {
  const s = (raw || '').trim();
  const low = s.toLowerCase();
  if (low === 'seattle mlk' || low === 'mlk seattle' || low === 'mlk') return 'MLK Seattle';
  if (low === 'kent') return 'Kent';
  if (low === 'fountain valley' || low === 'fv') return 'Fountain Valley';
  if (low === 'atlanta' || low === 'atl') return 'Atlanta';
  return 'Garden Grove';
}

export function deriveRegionFromBranch(branch: BranchName): RegionKey {
  if (branch === 'Atlanta') return 'Atlanta';
  if (branch === 'MLK Seattle' || branch === 'Kent') return 'SeattleKent';
  return 'OC';
}

function normalizeLikes(raw: unknown): LikesMetric | undefined {
  if (raw === 'x' || raw === 'X') return 'x';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === 'string') return parseLikesInput(raw);
  return undefined;
}

function normalizeOptionalNumber(raw: unknown): number | undefined {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/,/g, '');
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function normalizeBoolean(raw: unknown, defaultVal = false): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const low = raw.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'yes' || low === 'có') return true;
    if (low === 'false' || low === '0' || low === 'no' || low === 'không') return false;
  }
  if (typeof raw === 'number') return raw !== 0;
  return defaultVal;
}

export function normalizeKocRecord(raw: Partial<KocRecord>, idx = 0): KocRecord {
  const branch = normalizeBranchName(raw.branch);
  const region = raw.region || deriveRegionFromBranch(branch);
  const visitDate = raw.visitDate?.trim() || undefined;
  const airDate = raw.airDate?.trim() || undefined;
  const visitMonth = raw.visitMonth?.trim() || deriveMonthFromIsoDate(visitDate) || raw.kpiMonth?.trim() || undefined;
  const airMonth = raw.airMonth?.trim() || deriveMonthFromIsoDate(airDate) || undefined;
  const handleRaw = (raw.handle || '').trim();
  const handle = handleRaw
    ? handleRaw.startsWith('@')
      ? handleRaw
      : `@${handleRaw}`
    : `@koc_${idx + 1}`;
  const name = (raw.name || handle.replace(/^@/, '')).trim();

  const normalizedScore = normalizeOptionalNumber(raw.score);
  const autoQualifiedApproval: LeadApprovalStep =
    raw.approvalStep
      ? (raw.approvalStep as LeadApprovalStep)
      : normalizedScore !== undefined &&
          normalizedScore >= 75 &&
          raw.verdict !== 'KHÔNG NÊN HỢP TÁC'
        ? '4_approved'
        : '1_unscored';

  return {
    id: raw.id?.trim() || `koc-imp-${Date.now()}-${idx}`,
    kocCode: raw.kocCode?.trim() || undefined,
    year: raw.year === 2027 ? 2027 : 2026,
    name,
    handle,
    niche: raw.niche?.trim() || undefined,
    profileUrl:
      raw.profileUrl?.trim() ||
      `https://instagram.com/${handle.replace(/^@/, '')}`,
    platform: raw.platform === 'TikTok' ? 'TikTok' : 'Instagram',
    followers: normalizeOptionalNumber(raw.followers) ?? 2500,
    region,
    branch,
    offer: raw.offer?.trim() || getBranchOffer(branch),
    discountCode: raw.discountCode?.trim() || undefined,
    stage:
      (raw.stage as BookingStage) ||
      (autoQualifiedApproval === '4_approved' ? 'outbound' : 'sourcing'),
    approvalStep: autoQualifiedApproval,
    grade: (raw.grade as LeadGrade) || undefined,
    verifiedStatsNote: raw.verifiedStatsNote || undefined,
    reminderCount: normalizeOptionalNumber(raw.reminderCount) ?? 0,
    reminderDue: raw.reminderDue,
    chatboxStatus: (raw.chatboxStatus as ChatboxStatus) || 'Chưa liên hệ',
    paidFeeAsk: raw.paidFeeAsk || undefined,
    sourceFound: raw.sourceFound?.trim() || 'Master Sheet Import',
    evidenceUrl: raw.evidenceUrl?.trim() || undefined,
    dateFound: raw.dateFound?.trim() || '30/12/2026',
    dateInvited: raw.dateInvited?.trim() || undefined,
    recollabDate: raw.recollabDate?.trim() || undefined,
    score: normalizeOptionalNumber(raw.score),
    verdict: (raw.verdict as ScoreVerdict) || undefined,
    scoreBreakdown: raw.scoreBreakdown,
    needsManualCheck: raw.needsManualCheck || undefined,
    isBooked: normalizeBoolean(raw.isBooked, Boolean(visitDate || raw.postLink)),
    visitOutcome: (raw.visitOutcome as VisitOutcome) || 'Chờ visit',
    email: raw.email?.trim() || undefined,
    phone: raw.phone?.trim() || undefined,
    visitDate,
    visitTime: raw.visitTime?.trim() || undefined,
    kpiWeek: raw.kpiWeek?.trim() || undefined,
    kpiMonth: raw.kpiMonth?.trim() || visitMonth || undefined,
    visitMonth,
    airMonth,
    mailStatus: (raw.mailStatus as MailStatus) || 'Chưa gửi',
    storeStatus: (raw.storeStatus as StoreStatus) || 'Chưa báo',
    portalLink: raw.portalLink?.trim() || undefined,
    portalOpenedAt: raw.portalOpenedAt?.trim() || undefined,
    dmReminded: raw.dmReminded,
    followUpDone: raw.followUpDone,
    previewReceived: raw.previewReceived,
    previewApproved: raw.previewApproved,
    previewChecklist: raw.previewChecklist,
    airDate,
    postLink: raw.postLink?.trim() || undefined,
    videoAirSaved: normalizeBoolean(raw.videoAirSaved, false),
    views: normalizeOptionalNumber(raw.views),
    likes: normalizeLikes(raw.likes),
    comments: normalizeOptionalNumber(raw.comments),
    kocReplyUniqueCount: normalizeOptionalNumber(raw.kocReplyUniqueCount),
    performanceScreenshot7d: raw.performanceScreenshot7d,
    agreedRawSource: normalizeBoolean(raw.agreedRawSource, false),
    returnedRawSource: normalizeBoolean(raw.returnedRawSource, false),
    rawFilesCount: normalizeOptionalNumber(raw.rawFilesCount),
    contentStorage:
      (raw.contentStorage as RawStorageStatus) ||
      (normalizeBoolean(raw.returnedRawSource, false)
        ? 'Đã lưu kho'
        : normalizeBoolean(raw.agreedRawSource, false)
          ? 'Đang chờ raw'
          : 'Chưa yêu cầu'),
    driveFolderLink: raw.driveFolderLink?.trim() || undefined,
    isHistoricalArchive: raw.isHistoricalArchive,
    notes: raw.notes || undefined,
    updatedToday: raw.updatedToday,
  };
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function normalizeMonthlyConfig(
  monthKey: string,
  rawConfig: unknown,
  fallbackConfig?: MonthlyReportConfig
): MonthlyReportConfig {
  const base = fallbackConfig ?? createDefaultMonthlyConfig(monthKey);
  if (!isPlainRecord(rawConfig)) {
    return base;
  }
  const rawTargets = isPlainRecord(rawConfig.targets) ? rawConfig.targets : {};
  const rawBaseline = isPlainRecord(rawConfig.prevMonthBaseline)
    ? rawConfig.prevMonthBaseline
    : {};

  return {
    month:
      typeof rawConfig.month === 'string' && rawConfig.month.trim()
        ? rawConfig.month.trim()
        : base.month,
    title:
      typeof rawConfig.title === 'string' && rawConfig.title.trim()
        ? rawConfig.title
        : base.title,
    targets: {
      storeVisitsTarget:
        typeof rawTargets.storeVisitsTarget === 'number' &&
        Number.isFinite(rawTargets.storeVisitsTarget)
          ? rawTargets.storeVisitsTarget
          : base.targets.storeVisitsTarget,
      newBookingsTarget:
        typeof rawTargets.newBookingsTarget === 'number' &&
        Number.isFinite(rawTargets.newBookingsTarget)
          ? rawTargets.newBookingsTarget
          : base.targets.newBookingsTarget,
      airPostsTarget:
        typeof rawTargets.airPostsTarget === 'number' &&
        Number.isFinite(rawTargets.airPostsTarget)
          ? rawTargets.airPostsTarget
          : base.targets.airPostsTarget,
      totalViewsTarget:
        typeof rawTargets.totalViewsTarget === 'number' &&
        Number.isFinite(rawTargets.totalViewsTarget)
          ? rawTargets.totalViewsTarget
          : base.targets.totalViewsTarget,
      avgErTargetPct:
        typeof rawTargets.avgErTargetPct === 'number' &&
        Number.isFinite(rawTargets.avgErTargetPct)
          ? rawTargets.avgErTargetPct
          : base.targets.avgErTargetPct,
      rawSourcesTarget:
        typeof rawTargets.rawSourcesTarget === 'number' &&
        Number.isFinite(rawTargets.rawSourcesTarget)
          ? rawTargets.rawSourcesTarget
          : base.targets.rawSourcesTarget,
      redeemTarget:
        typeof rawTargets.redeemTarget === 'number' &&
        Number.isFinite(rawTargets.redeemTarget)
          ? rawTargets.redeemTarget
          : base.targets.redeemTarget,
    },
    prevMonthBaseline: {
      storeVisits:
        typeof rawBaseline.storeVisits === 'number' &&
        Number.isFinite(rawBaseline.storeVisits)
          ? rawBaseline.storeVisits
          : base.prevMonthBaseline.storeVisits,
      newBookings:
        typeof rawBaseline.newBookings === 'number' &&
        Number.isFinite(rawBaseline.newBookings)
          ? rawBaseline.newBookings
          : base.prevMonthBaseline.newBookings,
      airPosts:
        typeof rawBaseline.airPosts === 'number' &&
        Number.isFinite(rawBaseline.airPosts)
          ? rawBaseline.airPosts
          : base.prevMonthBaseline.airPosts,
      totalViews:
        typeof rawBaseline.totalViews === 'number' &&
        Number.isFinite(rawBaseline.totalViews)
          ? rawBaseline.totalViews
          : base.prevMonthBaseline.totalViews,
      avgErPct:
        typeof rawBaseline.avgErPct === 'number' &&
        Number.isFinite(rawBaseline.avgErPct)
          ? rawBaseline.avgErPct
          : base.prevMonthBaseline.avgErPct,
      rawSources:
        typeof rawBaseline.rawSources === 'number' &&
        Number.isFinite(rawBaseline.rawSources)
          ? rawBaseline.rawSources
          : base.prevMonthBaseline.rawSources,
      redeems:
        typeof rawBaseline.redeems === 'number' &&
        Number.isFinite(rawBaseline.redeems)
          ? rawBaseline.redeems
          : base.prevMonthBaseline.redeems,
    },
    pillars: Array.isArray(rawConfig.pillars)
      ? (rawConfig.pillars as MonthlyPillar[])
      : base.pillars,
    staffAssignments: Array.isArray(rawConfig.staffAssignments)
      ? (rawConfig.staffAssignments as StaffAssignmentItem[])
      : base.staffAssignments,
    operationalNotes: Array.isArray(rawConfig.operationalNotes)
      ? (rawConfig.operationalNotes as string[])
      : base.operationalNotes,
    nextMonthKpis: Array.isArray(rawConfig.nextMonthKpis)
      ? (rawConfig.nextMonthKpis as NextMonthKpiItem[])
      : base.nextMonthKpis,
  };
}

export function exportStateJson(state: AppState): string {
  return JSON.stringify(state, null, 2);
}

export function parseStateJson(
  raw: string,
  fallback: AppState
): { ok: true; state: AppState } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Dữ liệu JSON không hợp lệ.' };
    }
    if (!Array.isArray(parsed.kocs) || !Array.isArray(parsed.approvals)) {
      return {
        ok: false,
        error: 'File JSON không đúng cấu trúc Mía & More Office OS (thiếu kocs hoặc approvals).',
      };
    }

    const isLegacyV4 = !parsed.monthlyConfigs || !parsed.redeemRecords;
    const rawNavStr = typeof parsed.activeNav === 'string' ? parsed.activeNav : undefined;
    const mappedNav =
      rawNavStr === 'automation' || rawNavStr === 'approvals'
        ? 'flow'
        : (rawNavStr as NavSection | undefined);
    let activeNav: NavSection =
      mappedNav && VALID_NAVS.includes(mappedNav) ? mappedNav : fallback.activeNav;
    if (isLegacyV4 && (!mappedNav || mappedNav === 'overview')) {
      activeNav = fallback.activeNav;
    }

    const kocs: KocRecord[] = parsed.kocs.map((k: Partial<KocRecord>, idx: number) =>
      normalizeKocRecord(k, idx)
    );

    const hasValidMonthlyConfigs =
      isPlainRecord(parsed.monthlyConfigs);
    const monthlyConfigs: Record<string, MonthlyReportConfig> = {
      ...fallback.monthlyConfigs,
    };
    if (hasValidMonthlyConfigs) {
      for (const [monthKey, rawCfg] of Object.entries(
        parsed.monthlyConfigs as Record<string, unknown>
      )) {
        monthlyConfigs[monthKey] = normalizeMonthlyConfig(
          monthKey,
          rawCfg,
          fallback.monthlyConfigs[monthKey]
        );
      }
    }

    const redeemRecords: RedeemRecord[] = Array.isArray(parsed.redeemRecords)
      ? parsed.redeemRecords.map((r: Partial<RedeemRecord>, idx: number) => ({
          id: r.id || `rd-${Date.now()}-${idx}`,
          month: r.month || fallback.activeReportMonth,
          branch: normalizeBranchName(r.branch),
          kocName: r.kocName || 'KOC',
          discountCode: r.discountCode || '',
          prevCumulative: Number(r.prevCumulative) || 0,
          currentCumulative: Number(r.currentCumulative) || 0,
          note: r.note || undefined,
        }))
      : [...fallback.redeemRecords];

    const state: AppState = {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      mode: parsed.mode === '3d' ? '3d' : '2d',
      activeNav,
      activeRole:
        parsed.activeRole === 'phuong' || parsed.activeRole === 'bks'
          ? parsed.activeRole
          : 'thi',
      activeYear: parsed.activeYear === 2027 ? 2027 : 2026,
      activeReportMonth:
        typeof parsed.activeReportMonth === 'string' && parsed.activeReportMonth.trim()
          ? parsed.activeReportMonth.trim()
          : fallback.activeReportMonth,
      autoReplyEnabled:
        typeof parsed.autoReplyEnabled === 'boolean'
          ? parsed.autoReplyEnabled
          : fallback.autoReplyEnabled,
      kocs,
      approvals: parsed.approvals,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : fallback.tasks,
      brainRules: Array.isArray(parsed.brainRules)
        ? parsed.brainRules
        : fallback.brainRules,
      rooms: Array.isArray(parsed.rooms) ? parsed.rooms : fallback.rooms,
      team: Array.isArray(parsed.team) ? parsed.team : fallback.team,
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : fallback.auditLog,
      monthlyConfigs,
      redeemRecords,
    };

    return { ok: true, state };
  } catch {
    return { ok: false, error: 'JSON không hợp lệ. Vui lòng kiểm tra lại cú pháp.' };
  }
}

const CSV_HEADERS = [
  'record_type',
  'id',
  'koc_code',
  'year',
  'name',
  'handle',
  'niche',
  'profile_url',
  'platform',
  'followers',
  'region',
  'branch',
  'offer',
  'discount_code',
  'stage',
  'approval_step',
  'grade',
  'score',
  'score_breakdown',
  'verdict',
  'chatbox_status',
  'source_found',
  'evidence_url',
  'date_found',
  'date_invited',
  'recollab_date',
  'reminder_count',
  'is_booked',
  'visit_outcome',
  'visit_date',
  'visit_time',
  'kpi_week',
  'kpi_month',
  'visit_month',
  'air_month',
  'mail_status',
  'store_status',
  'portal_link',
  'preview_received',
  'preview_approved',
  'preview_checklist_json',
  'air_date',
  'post_link',
  'video_air_saved',
  'views',
  'likes',
  'comments',
  'koc_reply_unique',
  'agreed_raw_r',
  'returned_raw_s',
  'content_storage_t',
  'drive_folder_link',
  'perf_shot_7d',
  'is_historical_archive',
  'email',
  'phone',
  'notes',
  'month',
  'title',
  'targets_json',
  'prev_baseline_json',
  'pillars_json',
  'staff_json',
  'op_notes_json',
  'next_kpi_label',
  'next_kpi_target',
  'next_kpi_owner',
  'next_kpi_note',
  'redeem_prev_cum',
  'redeem_curr_cum',
  'extra_json',
] as const;

type CsvColumn = (typeof CSV_HEADERS)[number];

function escapeCsvCell(value: unknown): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function emptyRowMap(): Record<CsvColumn, string> {
  const row = {} as Record<CsvColumn, string>;
  for (const h of CSV_HEADERS) row[h] = '';
  return row;
}

function serializeCsvRow(row: Record<CsvColumn, string>): string {
  return CSV_HEADERS.map((h) => escapeCsvCell(row[h])).join(',');
}

export function exportMasterCsv(
  state: AppState,
  options?: { kocsOnly?: boolean }
): string {
  const lines: string[] = [CSV_HEADERS.join(',')];

  for (const k of state.kocs) {
    const row = emptyRowMap();
    row.record_type = 'KOC';
    row.id = k.id;
    row.koc_code = k.kocCode || '';
    row.year = String(k.year);
    row.name = k.name;
    row.handle = k.handle;
    row.niche = k.niche || '';
    row.profile_url = k.profileUrl;
    row.platform = k.platform;
    row.followers = String(k.followers);
    row.region = k.region;
    row.branch = k.branch;
    row.offer = k.offer;
    row.discount_code = k.discountCode || '';
    row.stage = k.stage;
    row.approval_step = k.approvalStep;
    row.grade = k.grade || '';
    row.score = k.score !== undefined ? String(k.score) : '';
    row.score_breakdown = k.scoreBreakdown ? JSON.stringify(k.scoreBreakdown) : '';
    row.verdict = k.verdict || '';
    row.chatbox_status = k.chatboxStatus;
    row.source_found = k.sourceFound;
    row.evidence_url = k.evidenceUrl || '';
    row.date_found = k.dateFound;
    row.date_invited = k.dateInvited || '';
    row.recollab_date = k.recollabDate || '';
    row.reminder_count = String(k.reminderCount);
    row.is_booked = k.isBooked ? 'TRUE' : 'FALSE';
    row.visit_outcome = k.visitOutcome;
    row.visit_date = k.visitDate || '';
    row.visit_time = k.visitTime || '';
    row.kpi_week = k.kpiWeek || '';
    row.kpi_month = k.kpiMonth || '';
    row.visit_month = k.visitMonth || '';
    row.air_month = k.airMonth || '';
    row.mail_status = k.mailStatus;
    row.store_status = k.storeStatus;
    row.portal_link = k.portalLink || '';
    row.preview_received = k.previewReceived ? 'TRUE' : 'FALSE';
    row.preview_approved = k.previewApproved ? 'TRUE' : 'FALSE';
    row.preview_checklist_json = k.previewChecklist ? JSON.stringify(k.previewChecklist) : '';
    row.air_date = k.airDate || '';
    row.post_link = k.postLink || '';
    row.video_air_saved = k.videoAirSaved ? 'TRUE' : 'FALSE';
    row.views = k.views !== undefined ? String(k.views) : '';
    row.likes = k.likes !== undefined ? String(k.likes) : '';
    row.comments = k.comments !== undefined ? String(k.comments) : '';
    row.koc_reply_unique = k.kocReplyUniqueCount !== undefined ? String(k.kocReplyUniqueCount) : '';
    row.agreed_raw_r = k.agreedRawSource ? 'TRUE' : 'FALSE';
    row.returned_raw_s = k.returnedRawSource ? 'TRUE' : 'FALSE';
    row.content_storage_t = k.contentStorage;
    row.drive_folder_link = k.driveFolderLink || '';
    row.perf_shot_7d = k.performanceScreenshot7d ? 'TRUE' : 'FALSE';
    row.is_historical_archive = k.isHistoricalArchive ? 'TRUE' : 'FALSE';
    row.email = k.email || '';
    row.phone = k.phone || '';
    row.notes = k.notes || '';
    const extra: Record<string, unknown> = {};
    if (k.verifiedStatsNote !== undefined) extra.verifiedStatsNote = k.verifiedStatsNote;
    if (k.reminderDue !== undefined) extra.reminderDue = k.reminderDue;
    if (k.paidFeeAsk !== undefined) extra.paidFeeAsk = k.paidFeeAsk;
    if (k.needsManualCheck !== undefined) extra.needsManualCheck = k.needsManualCheck;
    if (k.portalOpenedAt !== undefined) extra.portalOpenedAt = k.portalOpenedAt;
    if (k.dmReminded !== undefined) extra.dmReminded = k.dmReminded;
    if (k.followUpDone !== undefined) extra.followUpDone = k.followUpDone;
    if (k.rawFilesCount !== undefined) extra.rawFilesCount = k.rawFilesCount;
    if (k.updatedToday !== undefined) extra.updatedToday = k.updatedToday;
    row.extra_json = Object.keys(extra).length > 0 ? JSON.stringify(extra) : '';
    lines.push(serializeCsvRow(row));
  }

  if (!options?.kocsOnly) {
    for (const cfg of Object.values(state.monthlyConfigs)) {
      const cfgRow = emptyRowMap();
      cfgRow.record_type = 'KPI_TARGET';
      cfgRow.id = `cfg-${cfg.month}`;
      cfgRow.month = cfg.month;
      cfgRow.title = cfg.title;
      cfgRow.targets_json = JSON.stringify(cfg.targets);
      cfgRow.prev_baseline_json = JSON.stringify(cfg.prevMonthBaseline);
      cfgRow.pillars_json = JSON.stringify(cfg.pillars);
      cfgRow.staff_json = JSON.stringify(cfg.staffAssignments);
      cfgRow.op_notes_json = JSON.stringify(cfg.operationalNotes);
      lines.push(serializeCsvRow(cfgRow));

      for (const nk of cfg.nextMonthKpis) {
        const nkRow = emptyRowMap();
        nkRow.record_type = 'NEXT_KPI';
        nkRow.id = nk.id;
        nkRow.month = cfg.month;
        nkRow.next_kpi_label = nk.label;
        nkRow.next_kpi_target = nk.target;
        nkRow.next_kpi_owner = nk.owner;
        nkRow.next_kpi_note = nk.note;
        lines.push(serializeCsvRow(nkRow));
      }
    }

    for (const rd of state.redeemRecords) {
      const rdRow = emptyRowMap();
      rdRow.record_type = 'REDEEM';
      rdRow.id = rd.id;
      rdRow.month = rd.month;
      rdRow.branch = rd.branch;
      rdRow.name = rd.kocName;
      rdRow.discount_code = rd.discountCode;
      rdRow.redeem_prev_cum = String(rd.prevCumulative);
      rdRow.redeem_curr_cum = String(rd.currentCumulative);
      rdRow.notes = rd.note || '';
      lines.push(serializeCsvRow(rdRow));
    }
  }

  return '\uFEFF' + lines.join('\r\n');
}

function parseCsvMatrix(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

function safeJsonParse<T>(raw: string | undefined): T | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

export function importMasterCsv(
  csvText: string,
  currentState: AppState
):
  | {
      ok: true;
      kocs: KocRecord[];
      monthlyConfigs: Record<string, MonthlyReportConfig>;
      redeemRecords: RedeemRecord[];
      warnings: string[];
    }
  | { ok: false; error: string } {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return { ok: false, error: 'File CSV trống hoặc thiếu dòng dữ liệu.' };
  }

  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const warnings: string[] = [];

  const getVal = (row: string[], ...aliases: string[]): string => {
    for (const alias of aliases) {
      const idx = headers.indexOf(alias.toLowerCase());
      if (idx !== -1 && idx < row.length) {
        return row[idx].trim();
      }
    }
    return '';
  };

  const kocs: KocRecord[] = [];
  const parsedConfigs: Record<string, MonthlyReportConfig> = {};
  const nextKpisByMonth: Record<string, NextMonthKpiItem[]> = {};
  const parsedRedeems: RedeemRecord[] = [];
  let hasNonKocMetadata = false;

  for (let r = 1; r < matrix.length; r += 1) {
    const row = matrix[r];
    const recType = (getVal(row, 'record_type') || 'KOC').toUpperCase();

    if (recType === 'KPI_TARGET') {
      hasNonKocMetadata = true;
      const month = getVal(row, 'month', 'kpi_month');
      if (!month) {
        warnings.push(`Dòng ${r + 1}: KPI_TARGET thiếu month, đã bỏ qua.`);
        continue;
      }
      const base =
        currentState.monthlyConfigs[month] ?? createDefaultMonthlyConfig(month);
      const targets = safeJsonParse<MonthlyKpiTargets>(getVal(row, 'targets_json'));
      const prevBaseline = safeJsonParse<MonthlyReportConfig['prevMonthBaseline']>(
        getVal(row, 'prev_baseline_json')
      );
      const pillars = safeJsonParse<MonthlyPillar[]>(getVal(row, 'pillars_json'));
      const staffAssignments = safeJsonParse<StaffAssignmentItem[]>(
        getVal(row, 'staff_json')
      );
      const operationalNotes = safeJsonParse<string[]>(getVal(row, 'op_notes_json'));

      parsedConfigs[month] = {
        month,
        title: getVal(row, 'title') || base.title,
        targets: targets || base.targets,
        prevMonthBaseline: prevBaseline || base.prevMonthBaseline,
        pillars: pillars || base.pillars,
        staffAssignments: staffAssignments || base.staffAssignments,
        operationalNotes: operationalNotes || base.operationalNotes,
        nextMonthKpis: [],
      };
      continue;
    }

    if (recType === 'NEXT_KPI') {
      hasNonKocMetadata = true;
      const month = getVal(row, 'month', 'kpi_month');
      if (!month) continue;
      if (!nextKpisByMonth[month]) nextKpisByMonth[month] = [];
      nextKpisByMonth[month].push({
        id: getVal(row, 'id') || `nk-${r}`,
        label: getVal(row, 'next_kpi_label', 'label', 'title') || 'KPI',
        target: getVal(row, 'next_kpi_target', 'target'),
        owner: getVal(row, 'next_kpi_owner', 'owner') || 'Thi',
        note: getVal(row, 'next_kpi_note', 'notes', 'note'),
      });
      continue;
    }

    if (recType === 'REDEEM') {
      hasNonKocMetadata = true;
      const month = getVal(row, 'month', 'kpi_month') || currentState.activeReportMonth;
      const branchRaw = getVal(row, 'branch', 'chi nhánh');
      parsedRedeems.push({
        id: getVal(row, 'id') || `rd-imp-${r}`,
        month,
        branch: normalizeBranchName(branchRaw),
        kocName: getVal(row, 'name', 'koc_name', 'koc') || 'KOC',
        discountCode: getVal(row, 'discount_code', 'code', 'mã'),
        prevCumulative: Number(getVal(row, 'redeem_prev_cum', 'prev_cumulative')) || 0,
        currentCumulative: Number(getVal(row, 'redeem_curr_cum', 'current_cumulative')) || 0,
        note: getVal(row, 'notes', 'note') || undefined,
      });
      continue;
    }

    // Default: KOC row (also supports Master-Sheet column names)
    const nameVal = getVal(row, 'name', 'koc', 'tên koc', 'profile');
    const handleVal = getVal(row, 'handle', 'ig', 'user_ig');
    if (!nameVal && !handleVal) {
      warnings.push(`Dòng ${r + 1}: thiếu tên và handle KOC, đã bỏ qua.`);
      continue;
    }

    const extra = safeJsonParse<Record<string, unknown>>(getVal(row, 'extra_json')) || {};
    const scoreBreakdown = safeJsonParse<{ a: number; b: number; c: number }>(
      getVal(row, 'score_breakdown')
    );
    const previewChecklist = safeJsonParse<PreviewChecklist>(
      getVal(row, 'preview_checklist_json')
    );
    const likesRaw = getVal(row, 'likes', 'like');
    const likesVal = likesRaw ? parseLikesInput(likesRaw) : undefined;
    const branchRaw = getVal(row, 'branch', 'chi nhánh', 'địa chỉ');
    const postLink = getVal(row, 'post_link', 'link', 'link bài');
    const visitDate = getVal(row, 'visit_date', 'ngày ghé');
    const airDate = getVal(row, 'air_date', 'ngày air');
    const isBookedRaw = getVal(row, 'is_booked');

    const rawKoc: Partial<KocRecord> = {
      id: getVal(row, 'id') || undefined,
      kocCode: getVal(row, 'koc_code', 'mã koc') || undefined,
      year: getVal(row, 'year') === '2027' ? 2027 : 2026,
      name: nameVal || handleVal.replace(/^@/, ''),
      handle: handleVal || `@${nameVal.toLowerCase().replace(/\s+/g, '')}`,
      niche: getVal(row, 'niche') || undefined,
      profileUrl: getVal(row, 'profile_url', 'profile') || undefined,
      platform: getVal(row, 'platform') === 'TikTok' ? 'TikTok' : 'Instagram',
      followers: normalizeOptionalNumber(getVal(row, 'followers')),
      region: (getVal(row, 'region') as RegionKey) || undefined,
      branch: normalizeBranchName(branchRaw),
      offer: getVal(row, 'offer') || undefined,
      discountCode: getVal(row, 'discount_code', 'code') || undefined,
      stage: (getVal(row, 'stage') as BookingStage) || undefined,
      approvalStep: (getVal(row, 'approval_step') as LeadApprovalStep) || undefined,
      grade: (getVal(row, 'grade') as LeadGrade) || undefined,
      score: normalizeOptionalNumber(getVal(row, 'score')),
      scoreBreakdown,
      verdict: (getVal(row, 'verdict') as ScoreVerdict) || undefined,
      chatboxStatus: (getVal(row, 'chatbox_status') as ChatboxStatus) || undefined,
      sourceFound: getVal(row, 'source_found') || undefined,
      evidenceUrl: getVal(row, 'evidence_url') || undefined,
      dateFound: getVal(row, 'date_found') || undefined,
      dateInvited: getVal(row, 'date_invited') || undefined,
      recollabDate: getVal(row, 'recollab_date') || undefined,
      reminderCount: normalizeOptionalNumber(getVal(row, 'reminder_count')),
      isBooked: isBookedRaw
        ? normalizeBoolean(isBookedRaw)
        : Boolean(visitDate || postLink),
      visitOutcome: (getVal(row, 'visit_outcome') as VisitOutcome) || (postLink || visitDate ? 'Đã đến' : 'Chờ visit'),
      visitDate: visitDate || undefined,
      visitTime: getVal(row, 'visit_time') || undefined,
      kpiWeek: getVal(row, 'kpi_week') || undefined,
      kpiMonth: getVal(row, 'kpi_month') || undefined,
      visitMonth: getVal(row, 'visit_month') || undefined,
      airMonth: getVal(row, 'air_month') || undefined,
      mailStatus: (getVal(row, 'mail_status') as MailStatus) || undefined,
      storeStatus: (getVal(row, 'store_status') as StoreStatus) || undefined,
      portalLink: getVal(row, 'portal_link') || undefined,
      previewReceived: getVal(row, 'preview_received')
        ? normalizeBoolean(getVal(row, 'preview_received'))
        : undefined,
      previewApproved: getVal(row, 'preview_approved')
        ? normalizeBoolean(getVal(row, 'preview_approved'))
        : undefined,
      previewChecklist,
      airDate: airDate || undefined,
      postLink: postLink || undefined,
      videoAirSaved: normalizeBoolean(getVal(row, 'video_air_saved'), Boolean(postLink)),
      views: normalizeOptionalNumber(getVal(row, 'views')),
      likes: likesVal,
      comments: normalizeOptionalNumber(getVal(row, 'comments', 'cmt')),
      kocReplyUniqueCount: normalizeOptionalNumber(getVal(row, 'koc_reply_unique')),
      agreedRawSource: normalizeBoolean(getVal(row, 'agreed_raw_r', 'cột r')),
      returnedRawSource: normalizeBoolean(getVal(row, 'returned_raw_s', 'cột s')),
      contentStorage: (getVal(row, 'content_storage_t', 'cột t') as RawStorageStatus) || undefined,
      driveFolderLink: getVal(row, 'drive_folder_link') || undefined,
      performanceScreenshot7d: getVal(row, 'perf_shot_7d')
        ? normalizeBoolean(getVal(row, 'perf_shot_7d'))
        : undefined,
      isHistoricalArchive: getVal(row, 'is_historical_archive')
        ? normalizeBoolean(getVal(row, 'is_historical_archive'))
        : undefined,
      email: getVal(row, 'email') || undefined,
      phone: getVal(row, 'phone') || undefined,
      notes: getVal(row, 'notes') || undefined,
      verifiedStatsNote: typeof extra.verifiedStatsNote === 'string' ? extra.verifiedStatsNote : undefined,
      reminderDue: typeof extra.reminderDue === 'boolean' ? extra.reminderDue : undefined,
      paidFeeAsk: typeof extra.paidFeeAsk === 'string' ? extra.paidFeeAsk : undefined,
      needsManualCheck: typeof extra.needsManualCheck === 'string' ? extra.needsManualCheck : undefined,
      portalOpenedAt: typeof extra.portalOpenedAt === 'string' ? extra.portalOpenedAt : undefined,
      dmReminded: typeof extra.dmReminded === 'boolean' ? extra.dmReminded : undefined,
      followUpDone: typeof extra.followUpDone === 'boolean' ? extra.followUpDone : undefined,
      rawFilesCount: typeof extra.rawFilesCount === 'number' ? extra.rawFilesCount : undefined,
      updatedToday: typeof extra.updatedToday === 'boolean' ? extra.updatedToday : undefined,
    };

    kocs.push(normalizeKocRecord(rawKoc, kocs.length));
  }

  if (kocs.length === 0) {
    return { ok: false, error: 'Không tìm thấy bản ghi KOC hợp lệ nào trong file CSV.' };
  }

  // Reconcile monthlyConfigs and redeemRecords
  let finalConfigs: Record<string, MonthlyReportConfig> = { ...currentState.monthlyConfigs };
  if (Object.keys(parsedConfigs).length > 0 || Object.keys(nextKpisByMonth).length > 0) {
    for (const [month, cfg] of Object.entries(parsedConfigs)) {
      finalConfigs[month] = {
        ...cfg,
        nextMonthKpis: nextKpisByMonth[month] || [],
      };
    }
    for (const [month, nkList] of Object.entries(nextKpisByMonth)) {
      if (!finalConfigs[month]) {
        const base =
          currentState.monthlyConfigs[month] ?? createDefaultMonthlyConfig(month);
        finalConfigs[month] = { ...base, nextMonthKpis: nkList };
      }
    }
  }

  const finalRedeems =
    parsedRedeems.length > 0 || hasNonKocMetadata
      ? parsedRedeems
      : currentState.redeemRecords;

  return {
    ok: true,
    kocs,
    monthlyConfigs: finalConfigs,
    redeemRecords: finalRedeems,
    warnings,
  };
}
