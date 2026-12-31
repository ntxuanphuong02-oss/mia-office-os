import { useEffect, useState } from 'react';
import {
  Layers,
  CheckCircle2,
  FileSpreadsheet,
  GitBranch,
} from 'lucide-react';
import {
  AppState,
  BookingStepId,
  BrainRule,
  BranchName,
  KocRecord,
  MonthlyKpiTargets,
  MyTaskItem,
  NavSection,
  NextMonthKpiItem,
  OfficeRoom,
  RedeemRecord,
  RoomSkill,
} from './types/booking';
import { INITIAL_STATE } from './data/seedData';
import {
  buildLivePortalUrl,
  deriveMonthFromIsoDate,
  isBranchPausedForNewBooking,
  isOverduePost,
} from './utils/scoring';
import {
  LeadSheetImportSummary,
  SHEET_QUALIFY_THRESHOLD,
} from './utils/automation';
import { detectPortalCodeFromLocation } from './utils/gasBridge';
import { createDefaultMonthlyConfig } from './utils/monthlyReport';
import { parseStateJson } from './utils/backupCodec';
import { Sidebar } from './components/Sidebar';
import { MonthlyReportView } from './components/MonthlyReportView';
import { OverviewView } from './components/OverviewView';
import { BookingFlowView } from './components/BookingFlowView';
import { KocPortalView } from './components/KocPortalView';
import { VisitCalendarView } from './components/VisitCalendarView';
import { ReportsView } from './components/ReportsView';
import { TeamAndResourcesView } from './components/DirectoryAndAdminViews';
import { Office3DView } from './components/Office3DView';
import { KocScorerModal } from './components/KocScorerModal';
import { BackupModal } from './components/BackupModal';

const STORAGE_KEY = 'mia_more_office_os_v9';

const NAV_TITLES: Record<NavSection, string> = {
  monthly_report: 'Báo cáo tháng (phần Booking) — Dành cho Sếp',
  overview: 'Tổng quan hôm nay — Phòng 01 Booking (Thi)',
  flow: 'Làm việc Booking (5 bước · Thi tự vận hành)',
  calendar: 'Lịch ghé quán & Báo Store (W1–W5)',
  reports: 'Báo cáo Ngày (Trello) & Báo cáo Tuần',
  team: 'Kho Sheet / Drive & Nhật ký vận hành',
};

function nowStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function App() {
  const [state, setState] = useState<AppState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const res = parseStateJson(saved, INITIAL_STATE);
        if (res.ok) return res.state;
      }
    } catch {
      // fallback
    }
    return INITIAL_STATE;
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activeFlowStep, setActiveFlowStep] = useState<BookingStepId>(1);
  const [showScorer, setShowScorer] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [urlPortalCode] = useState<string | null>(() => detectPortalCodeFromLocation());
  const [previewPortalCode, setPreviewPortalCode] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state]);

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const appendAudit = (
    prev: AppState,
    actor: string,
    actorType: 'thi' | 'phuong' | 'bks' | 'ai_skill',
    action: string
  ) => [
    {
      id: `au-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowStamp(),
      actor,
      actorType,
      action,
    },
    ...prev.auditLog,
  ];

  const overdueCount = state.kocs.filter(
    (k) => k.year === state.activeYear && isOverduePost(k)
  ).length;

  const handleToggleTask = (id: string) => {
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === id);
      const nextDone = target ? !target.done : true;
      return {
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
        auditLog: target
          ? appendAudit(
              prev,
              'Thi (Booking KOC)',
              'thi',
              `${nextDone ? 'Hoàn thành' : 'Mở lại'} đầu việc: "${target.title}"`
            )
          : prev.auditLog,
      };
    });
  };

  const handleAddTask = (task: Omit<MyTaskItem, 'id' | 'done'>) => {
    setState((prev) => ({
      ...prev,
      tasks: [{ ...task, id: `t-${Date.now()}`, done: false }, ...prev.tasks],
      auditLog: appendAudit(prev, 'Thi (Booking KOC)', 'thi', `Thêm việc: "${task.title}"`),
    }));
    notify('Đã thêm đầu việc mới cho Thi');
  };

  const handleSaveKoc = (koc: Omit<KocRecord, 'id'>) => {
    const autoIntoDm = koc.approvalStep === '4_approved';
    setState((prev) => ({
      ...prev,
      activeNav: 'flow',
      kocs: [{ ...koc, id: `koc-${Date.now()}` }, ...prev.kocs],
      auditLog: appendAudit(
        prev,
        'Thi (Booking KOC)',
        'thi',
        autoIntoDm
          ? `Chấm ${koc.name} (${koc.handle}) đạt ${koc.score ?? '—'}đ (≥${SHEET_QUALIFY_THRESHOLD}đ) → Vào thẳng Bước 1 (Mời DM)`
          : `Lưu ${koc.name} (${koc.handle}): ${koc.score ?? '—'}đ (tự lọc dưới ${SHEET_QUALIFY_THRESHOLD}đ)`
      ),
    }));
    setActiveFlowStep(1);
    notify(
      autoIntoDm
        ? `${koc.name} đạt ${koc.score}đ → Đã thêm thẳng vào Bước 1 (Mời DM ≥45s)!`
        : `${koc.name} chưa đạt ≥${SHEET_QUALIFY_THRESHOLD}đ — đã ẩn vào mục tự lọc.`
    );
  };

  const handleImportQualifiedLeads = (summary: LeadSheetImportSummary) => {
    if (summary.qualifiedKocs.length === 0) {
      notify(
        `Đã quét ${summary.totalRowsParsed} dòng: 0 KOC mới đủ ≥${SHEET_QUALIFY_THRESHOLD}đ OC (đã lọc bỏ ${summary.skippedBelowThreshold} <${SHEET_QUALIFY_THRESHOLD}đ, ${summary.skippedPausedBranch} Seattle/Kent, ${summary.skippedDuplicates} trùng).`
      );
      return;
    }
    setState((prev) => ({
      ...prev,
      kocs: [...summary.qualifiedKocs, ...prev.kocs],
      auditLog: appendAudit(
        prev,
        'Lead Sheet Auto-Sync',
        'ai_skill',
        `Tự lấy ${summary.qualifiedKocs.length} KOC ≥${SHEET_QUALIFY_THRESHOLD}đ từ Lead Sheet vào thẳng Bước 1 (Mời DM) · Tự lọc bỏ ${summary.skippedBelowThreshold} KOC <${SHEET_QUALIFY_THRESHOLD}đ`
      ),
    }));
    notify(
      `Đã lấy tự động ${summary.qualifiedKocs.length} KOC đủ ≥${SHEET_QUALIFY_THRESHOLD}đ vào danh sách mời DM (tự lọc bỏ ${summary.skippedBelowThreshold} ca chưa đủ điểm)!`
    );
  };

  const handleUpdateKoc = (id: string, patch: Partial<KocRecord>, auditAction?: string) => {
    const syncedPatch: Partial<KocRecord> = { ...patch };
    if (patch.visitDate && patch.visitMonth === undefined) {
      const m = deriveMonthFromIsoDate(patch.visitDate);
      if (m) syncedPatch.visitMonth = m;
    }
    if (patch.airDate && patch.airMonth === undefined) {
      const m = deriveMonthFromIsoDate(patch.airDate);
      if (m) syncedPatch.airMonth = m;
    }

    setState((prev) => ({
      ...prev,
      kocs: prev.kocs.map((k) => (k.id === id ? { ...k, ...syncedPatch } : k)),
      auditLog: auditAction
        ? appendAudit(prev, 'Thi (Booking KOC)', 'thi', auditAction)
        : prev.auditLog,
    }));
    if (auditAction) notify(auditAction);
  };

  const handleBookKoc = (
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
  ) => {
    if (isBranchPausedForNewBooking(details.branch)) {
      notify('Seattle/Kent tạm ngưng booking mới từ 16/12/2026 — chỉ xử lý hậu kỳ.');
      return;
    }
    const visitMonth = deriveMonthFromIsoDate(details.visitDate) || 'T01/2027';
    setState((prev) => {
      const target = prev.kocs.find((k) => k.id === id);
      if (!target) return prev;
      const prefix =
        details.branch === 'MLK Seattle' || details.branch === 'Kent'
          ? 'S'
          : details.branch === 'Atlanta'
            ? 'A'
            : 'O';
      const code = target.kocCode || `${prefix}-${Math.floor(1120 + Math.random() * 800)}`;
      const portalLink = buildLivePortalUrl({ ...target, kocCode: code });
      const region: KocRecord['region'] =
        details.branch === 'Atlanta'
          ? 'Atlanta'
          : details.branch === 'MLK Seattle' || details.branch === 'Kent'
            ? 'SeattleKent'
            : 'OC';
      return {
        ...prev,
        kocs: prev.kocs.map((k) =>
          k.id === id
            ? {
                ...k,
                kocCode: code,
                isBooked: true,
                stage: 'deal',
                region,
                chatboxStatus: 'Đồng ý hẹn',
                visitOutcome: 'Chờ visit',
                branch: details.branch,
                offer: details.offer,
                visitDate: details.visitDate,
                visitTime: details.visitTime,
                kpiWeek: 'W1',
                kpiMonth: visitMonth,
                visitMonth,
                email: details.email,
                phone: details.phone,
                agreedRawSource: details.agreedRawSource,
                contentStorage: details.agreedRawSource ? 'Đang chờ raw' : 'Không trả raw',
                portalLink,
                notes: details.notes,
                updatedToday: true,
              }
            : k
        ),
        auditLog: appendAudit(
          prev,
          'Thi (Booking KOC)',
          'thi',
          `Chốt lịch ${target.name} (${code} · ${details.branch}) → sang Bước 2 & tạo Link Portal`
        ),
      };
    });
    notify('Đã chốt lịch, tạo Link Portal & chuyển sang Bước 2 (Email & Báo Store)!');
  };

  const handleAddVisit = (payload: {
    name: string;
    handle: string;
    branch: BranchName;
    offer: string;
    visitDate: string;
    visitTime: string;
    kpiWeek: string;
    kpiMonth: string;
    email: string;
    phone: string;
    agreedRawSource: boolean;
  }) => {
    if (isBranchPausedForNewBooking(payload.branch)) {
      notify('Seattle/Kent tạm ngưng booking mới từ 16/12/2026 — chỉ xử lý hậu kỳ.');
      return;
    }
    const cleanHandle = payload.handle
      ? payload.handle.startsWith('@')
        ? payload.handle
        : `@${payload.handle}`
      : `@${payload.name.toLowerCase().replace(/\s+/g, '')}`;
    const prefix =
      payload.branch === 'MLK Seattle' || payload.branch === 'Kent'
        ? 'S'
        : payload.branch === 'Atlanta'
          ? 'A'
          : 'O';
    const code = `${prefix}-${Math.floor(1120 + Math.random() * 800)}`;
    const portalLink = buildLivePortalUrl({ id: code, kocCode: code } as KocRecord);
    const derivedVisitMonth = deriveMonthFromIsoDate(payload.visitDate) || payload.kpiMonth;
    const newKoc: KocRecord = {
      id: `koc-${Date.now()}`,
      kocCode: code,
      year: derivedVisitMonth.endsWith('2027') ? 2027 : state.activeYear,
      name: payload.name,
      handle: cleanHandle,
      profileUrl: `https://instagram.com/${cleanHandle.replace('@', '')}`,
      platform: 'Instagram',
      followers: 3000,
      region:
        payload.branch === 'Atlanta'
          ? 'Atlanta'
          : payload.branch === 'MLK Seattle' || payload.branch === 'Kent'
            ? 'SeattleKent'
            : 'OC',
      branch: payload.branch,
      offer: payload.offer,
      stage: 'deal',
      approvalStep: '4_approved',
      grade: 'Hạng A',
      reminderCount: 0,
      chatboxStatus: 'Đồng ý hẹn',
      sourceFound: 'Thêm từ Lịch ghé quán',
      dateFound: '30/12/2026',
      dateInvited: '30/12/2026',
      isBooked: true,
      visitOutcome: 'Chờ visit',
      email: payload.email || undefined,
      phone: payload.phone || undefined,
      visitDate: payload.visitDate,
      visitTime: payload.visitTime,
      kpiWeek: payload.kpiWeek,
      kpiMonth: payload.kpiMonth || derivedVisitMonth,
      visitMonth: derivedVisitMonth,
      mailStatus: 'Chưa gửi',
      storeStatus: 'Chưa báo',
      portalLink,
      videoAirSaved: false,
      agreedRawSource: payload.agreedRawSource,
      returnedRawSource: false,
      contentStorage: payload.agreedRawSource ? 'Đang chờ raw' : 'Không trả raw',
      updatedToday: true,
    };
    setState((prev) => ({
      ...prev,
      kocs: [newKoc, ...prev.kocs],
      auditLog: appendAudit(
        prev,
        'Thi (Booking KOC)',
        'thi',
        `Thêm lịch ghé ${newKoc.name} (${code} · ${payload.kpiWeek} · ${payload.branch})`
      ),
    }));
    notify(`Đã thêm lịch ghé ${newKoc.name} (${code}) vào ${payload.kpiWeek}`);
  };

  const handleMarkDmSent = (koc: KocRecord) => {
    handleUpdateKoc(
      koc.id,
      {
        stage: 'outbound',
        dateInvited: '30/12/2026',
        chatboxStatus: 'Chưa phản hồi',
        updatedToday: true,
      },
      `Bước 1 · Đã copy & gửi mời ${koc.name} (${koc.handle})`
    );
  };

  const handlePortalOpened = (kocId: string) => {
    setState((prev) => ({
      ...prev,
      kocs: prev.kocs.map((k) =>
        k.id === kocId && !k.portalOpenedAt ? { ...k, portalOpenedAt: nowStamp() } : k
      ),
    }));
  };

  const handlePortalSubmit = (
    kocId: string,
    payload: {
      postLink?: string | null;
      videoAirSaved?: boolean;
      uploadedAirFiles?: { id: string; name: string; sizeLabel?: string }[];
      rawFilesCount?: number;
      returnedRawSource?: boolean;
      uploadedRawFiles?: { id: string; name: string; sizeLabel?: string }[];
      driveFolderUrl?: string;
    }
  ) => {
    setState((prev) => {
      const target = prev.kocs.find((k) => k.id === kocId);
      if (!target) return prev;
      const patch: Partial<KocRecord> = { updatedToday: true };
      const notes: string[] = [];

      if (payload.postLink === null) {
        patch.postLink = undefined;
        notes.push('Đã xóa Post Link');
      } else if (payload.postLink) {
        patch.postLink = payload.postLink;
        patch.airDate = target.airDate || '2026-12-30';
        patch.airMonth = deriveMonthFromIsoDate(patch.airDate) || 'T12/2026';
        notes.push('Đã lưu Post Link');
      }

      if (payload.videoAirSaved !== undefined) {
        patch.videoAirSaved = payload.videoAirSaved;
        notes.push(payload.videoAirSaved ? 'Đã lưu Video Air' : 'Đã gỡ Video Air');
      }
      if (payload.uploadedAirFiles !== undefined) {
        patch.uploadedAirFiles = payload.uploadedAirFiles;
      }

      if (payload.uploadedRawFiles !== undefined && target.agreedRawSource) {
        patch.uploadedRawFiles = payload.uploadedRawFiles;
      }
      if (payload.returnedRawSource !== undefined && target.agreedRawSource) {
        patch.returnedRawSource = payload.returnedRawSource;
        patch.rawFilesCount = payload.rawFilesCount ?? 0;
        patch.contentStorage = payload.returnedRawSource ? 'Đã lưu kho' : 'Đang chờ raw';
        if (payload.driveFolderUrl) patch.driveFolderLink = payload.driveFolderUrl;
        notes.push(
          payload.returnedRawSource
            ? `Cập nhật ${patch.rawFilesCount} file Raw`
            : 'Đã gỡ hết file Raw'
        );
      } else if (payload.rawFilesCount && target.agreedRawSource) {
        patch.returnedRawSource = true;
        patch.rawFilesCount = payload.rawFilesCount;
        patch.contentStorage = 'Đã lưu kho';
        if (payload.driveFolderUrl) patch.driveFolderLink = payload.driveFolderUrl;
        notes.push(`Đã up ${payload.rawFilesCount} file Raw`);
      }

      return {
        ...prev,
        kocs: prev.kocs.map((k) => (k.id === kocId ? { ...k, ...patch } : k)),
        auditLog: appendAudit(
          prev,
          `KOC Portal (${target.name})`,
          'ai_skill',
          `${target.name} cập nhật Portal (?k=${target.kocCode || target.id})${
            notes.length ? ` · ${notes.join(' · ')}` : ''
          }`
        ),
      };
    });
  };

  const handleToggleTool = (roomId: string, toolId: string) => {
    setState((prev) => ({
      ...prev,
      rooms: prev.rooms.map((r) =>
        r.id === roomId
          ? { ...r, tools: r.tools.map((t) => (t.id === toolId ? { ...t, connected: !t.connected } : t)) }
          : r
      ),
    }));
  };

  const handleRunSkill = (room: OfficeRoom, skill: RoomSkill) => {
    setState((prev) => ({
      ...prev,
      auditLog: appendAudit(
        prev,
        `AI Skill (${skill.command})`,
        'ai_skill',
        `Thi chạy ${skill.command} tại ${room.shortName}`
      ),
    }));
    notify(`Đã chạy ${skill.command} cho Phòng 01 Booking (Thi)!`);
  };

  const handleAddBrainRule = (rule: Omit<BrainRule, 'id'>) => {
    setState((prev) => ({
      ...prev,
      brainRules: [...prev.brainRules, { ...rule, id: `br-${Date.now()}` }],
      auditLog: appendAudit(prev, 'Thi (Booking KOC)', 'thi', `Thêm quy tắc The BRAIN: "${rule.title}"`),
    }));
    notify('Đã lưu quy tắc mới vào The BRAIN');
  };

  const handleCycleWorkMode = (memberId: string, dayIndex: number) => {
    const order: ('Onsite' | 'Remote' | 'Off')[] = ['Onsite', 'Remote', 'Off'];
    setState((prev) => ({
      ...prev,
      team: prev.team.map((m) => {
        if (m.id !== memberId) return m;
        const copy = [...m.workMode];
        copy[dayIndex] = order[(order.indexOf(m.workMode[dayIndex]) + 1) % order.length];
        return { ...m, workMode: copy };
      }),
    }));
  };

  // Monthly Report State Handlers
  const handleUpdateMonthlyTargets = (month: string, patch: Partial<MonthlyKpiTargets>) => {
    setState((prev) => {
      const existing = prev.monthlyConfigs[month] ?? createDefaultMonthlyConfig(month);
      return {
        ...prev,
        monthlyConfigs: {
          ...prev.monthlyConfigs,
          [month]: { ...existing, targets: { ...existing.targets, ...patch } },
        },
      };
    });
  };

  const handleUpdateNextMonthKpi = (
    month: string,
    kpiId: string,
    patch: Partial<NextMonthKpiItem>
  ) => {
    setState((prev) => {
      const existing = prev.monthlyConfigs[month] ?? createDefaultMonthlyConfig(month);
      return {
        ...prev,
        monthlyConfigs: {
          ...prev.monthlyConfigs,
          [month]: {
            ...existing,
            nextMonthKpis: existing.nextMonthKpis.map((item) =>
              item.id === kpiId ? { ...item, ...patch } : item
            ),
          },
        },
      };
    });
  };

  const handleUpdateRedeem = (id: string, patch: Partial<RedeemRecord>) => {
    setState((prev) => ({
      ...prev,
      redeemRecords: prev.redeemRecords.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  };

  const handleAddRedeem = (record: Omit<RedeemRecord, 'id'>) => {
    setState((prev) => ({
      ...prev,
      redeemRecords: [
        ...prev.redeemRecords,
        { ...record, id: `rd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` },
      ],
      auditLog: appendAudit(
        prev,
        'Thi (Booking KOC)',
        'thi',
        `Thêm dòng Redeem ${record.kocName} (${record.branch}) vào kỳ ${record.month}`
      ),
    }));
    notify(`Đã thêm dòng Redeem cho ${record.kocName}`);
  };

  const handleDeleteRedeem = (id: string) => {
    setState((prev) => ({
      ...prev,
      redeemRecords: prev.redeemRecords.filter((r) => r.id !== id),
    }));
    notify('Đã xóa dòng Redeem');
  };

  const activePortalCode = urlPortalCode || previewPortalCode;
  if (activePortalCode) {
    const matchedKoc =
      state.kocs.find(
        (k) =>
          (k.kocCode && k.kocCode.toLowerCase() === activePortalCode.toLowerCase()) ||
          k.id.toLowerCase() === activePortalCode.toLowerCase()
      ) || null;
    return (
      <>
        <KocPortalView
          koc={matchedKoc}
          portalCode={activePortalCode}
          onOpenedPortal={handlePortalOpened}
          onSubmitPostAndFiles={handlePortalSubmit}
          onExitPreview={previewPortalCode ? () => setPreviewPortalCode(null) : undefined}
          onNotify={notify}
        />
        {toastMsg && (
          <div className="toast">
            <CheckCircle2 size={16} color="#c5e063" />
            <span>{toastMsg}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mode={state.mode}
        onChangeMode={(mode) => setState((p) => ({ ...p, mode }))}
        activeNav={state.activeNav}
        onSelectNav={(activeNav) => setState((p) => ({ ...p, activeNav }))}
        theme={state.theme}
        onChangeTheme={(theme) => setState((p) => ({ ...p, theme }))}
        overdueCount={overdueCount}
        onOpenBackup={() => setShowBackup(true)}
      />

      <main className="main-area">
        {state.mode === '3d' ? (
          <Office3DView
            rooms={state.rooms}
            brainRules={state.brainRules}
            tasks={state.tasks}
            pendingApprovalsCount={0}
            autoReplyEnabled={state.autoReplyEnabled}
            onToggleTool={handleToggleTool}
            onRunSkill={handleRunSkill}
            onAddBrainRule={handleAddBrainRule}
            onToggleAutoReply={() => setState((p) => ({ ...p, autoReplyEnabled: !p.autoReplyEnabled }))}
            onOpenApprovals2D={() => setState((p) => ({ ...p, mode: '2d', activeNav: 'flow' }))}
            onOpenPipeline2D={() => setState((p) => ({ ...p, mode: '2d', activeNav: 'flow' }))}
          />
        ) : (
          <>
            <header className="topbar">
              <div className="topbar-title-group">
                <h1 className="topbar-title">{NAV_TITLES[state.activeNav]}</h1>
                <span className="badge badge-green">
                  {state.activeNav === 'monthly_report'
                    ? `Kỳ ${state.activeReportMonth}`
                    : 'Thi · Booking'}
                </span>
              </div>
              <div className="topbar-actions">
                {state.activeNav === 'monthly_report' ? (
                  <button
                    className="btn btn-lime btn-sm"
                    onClick={() => setState((p) => ({ ...p, activeNav: 'flow' }))}
                  >
                    <GitBranch size={14} /> Vào làm việc Booking (5 bước)
                  </button>
                ) : (
                  <button
                    className="btn btn-lime btn-sm"
                    onClick={() => setState((p) => ({ ...p, activeNav: 'monthly_report' }))}
                  >
                    <FileSpreadsheet size={14} /> Báo cáo tháng (Sếp)
                  </button>
                )}
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => setState((p) => ({ ...p, mode: '3d' }))}
                >
                  <Layers size={14} /> 3D AI Office
                </button>
              </div>
            </header>

            <div className="scroll-body">
              {state.activeNav === 'monthly_report' && (
                <MonthlyReportView
                  state={state}
                  onChangeReportMonth={(activeReportMonth) =>
                    setState((p) => ({ ...p, activeReportMonth }))
                  }
                  onUpdateTargets={handleUpdateMonthlyTargets}
                  onUpdateNextMonthKpi={handleUpdateNextMonthKpi}
                  onUpdateRedeem={handleUpdateRedeem}
                  onAddRedeem={handleAddRedeem}
                  onDeleteRedeem={handleDeleteRedeem}
                  onUpdateKoc={handleUpdateKoc}
                  onSwitchToBookingFlow={() => setState((p) => ({ ...p, activeNav: 'flow' }))}
                  onSwitchToOverview={() => setState((p) => ({ ...p, activeNav: 'overview' }))}
                  onOpenCalendar={() => setState((p) => ({ ...p, activeNav: 'calendar' }))}
                  onOpenBackup={() => setShowBackup(true)}
                />
              )}

              {state.activeNav === 'overview' && (
                <OverviewView
                  activeYear={state.activeYear}
                  kocs={state.kocs}
                  tasks={state.tasks}
                  onToggleTask={handleToggleTask}
                  onAddTask={handleAddTask}
                  onOpen3D={() => setState((p) => ({ ...p, mode: '3d' }))}
                  onOpenFlowStep={(step) => {
                    setActiveFlowStep(step);
                    setState((p) => ({ ...p, activeNav: 'flow' }));
                  }}
                  onNavigate={(activeNav) => setState((p) => ({ ...p, activeNav }))}
                />
              )}

              {state.activeNav === 'flow' && (
                <BookingFlowView
                  kocs={state.kocs}
                  activeStep={activeFlowStep}
                  onChangeStep={setActiveFlowStep}
                  activeYear={state.activeYear}
                  onChangeYear={(activeYear) => setState((p) => ({ ...p, activeYear }))}
                  onOpenScorer={() => setShowScorer(true)}
                  onUpdateKoc={handleUpdateKoc}
                  onBookKoc={handleBookKoc}
                  onImportQualifiedLeads={handleImportQualifiedLeads}
                  onMarkDmSent={handleMarkDmSent}
                  onPreviewKocPortal={(code) => setPreviewPortalCode(code)}
                  onOpenMonthlyReport={() =>
                    setState((p) => ({ ...p, activeNav: 'monthly_report' }))
                  }
                  onOpenReports={() => setState((p) => ({ ...p, activeNav: 'reports' }))}
                  onNotify={notify}
                />
              )}

              {state.activeNav === 'calendar' && (
                <VisitCalendarView
                  kocs={state.kocs}
                  onUpdateKoc={handleUpdateKoc}
                  onAddVisit={handleAddVisit}
                  onPreviewKocPortal={(code) => setPreviewPortalCode(code)}
                  onNotify={notify}
                />
              )}

              {state.activeNav === 'reports' && (
                <ReportsView
                  kocs={state.kocs}
                  activeYear={state.activeYear}
                  onNotify={notify}
                />
              )}

              {state.activeNav === 'team' && (
                <TeamAndResourcesView
                  team={state.team}
                  logs={state.auditLog}
                  onCycleWorkMode={handleCycleWorkMode}
                />
              )}
            </div>
          </>
        )}
      </main>

      {showScorer && (
        <KocScorerModal onClose={() => setShowScorer(false)} onSaveKoc={handleSaveKoc} />
      )}

      {showBackup && (
        <BackupModal
          state={state}
          onClose={() => setShowBackup(false)}
          onImportJson={(next) => {
            setState(next);
            notify('Đã khôi phục toàn bộ dữ liệu từ JSON');
          }}
          onImportCsv={(payload) => {
            setState((prev) => ({
              ...prev,
              kocs: payload.kocs,
              monthlyConfigs: payload.monthlyConfigs,
              redeemRecords: payload.redeemRecords,
              auditLog: appendAudit(
                prev,
                'Thi (Booking KOC)',
                'thi',
                `Nhập dữ liệu từ CSV (${payload.kocs.length} KOC, ${payload.redeemRecords.length} Redeem)`
              ),
            }));
            notify(`Đã nhập CSV (${payload.kocs.length} KOC)`);
          }}
          onReset={() => {
            localStorage.removeItem(STORAGE_KEY);
            setState(INITIAL_STATE);
            notify('Đã đặt lại dữ liệu mẫu ban đầu');
          }}
        />
      )}

      {toastMsg && (
        <div className="toast">
          <CheckCircle2 size={16} color="#c5e063" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}

export default App;
