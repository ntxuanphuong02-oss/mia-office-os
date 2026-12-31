import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  Layers,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  AppState,
  BranchName,
  KocRecord,
  MonthlyKpiTargets,
  NextMonthKpiItem,
  RedeemRecord,
} from '../types/booking';
import { computeMonthlyReport, REPORT_BRANCHES } from '../utils/monthlyReport';
import { buildRawFolderName, deriveMonthFromIsoDate, parseLikesInput } from '../utils/scoring';

interface MonthlyReportViewProps {
  state: AppState;
  onChangeReportMonth: (month: string) => void;
  onUpdateTargets: (month: string, patch: Partial<MonthlyKpiTargets>) => void;
  onUpdateNextMonthKpi: (month: string, kpiId: string, patch: Partial<NextMonthKpiItem>) => void;
  onUpdateRedeem: (id: string, patch: Partial<RedeemRecord>) => void;
  onAddRedeem: (record: Omit<RedeemRecord, 'id'>) => void;
  onDeleteRedeem: (id: string) => void;
  onUpdateKoc: (id: string, patch: Partial<KocRecord>, auditAction?: string) => void;
  onSwitchToBookingFlow: () => void;
  onSwitchToOverview: () => void;
  onOpenCalendar: () => void;
  onOpenBackup: () => void;
}

function fmtNum(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US');
}

function fmtPct(actual: number, target: number): string {
  if (!target || target <= 0) return '—';
  return `${(Math.round((actual / target) * 1000) / 10).toFixed(1)}%`;
}

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({
  state,
  onChangeReportMonth,
  onUpdateTargets,
  onUpdateNextMonthKpi,
  onUpdateRedeem,
  onAddRedeem,
  onDeleteRedeem,
  onUpdateKoc,
  onSwitchToBookingFlow,
  onSwitchToOverview,
  onOpenCalendar,
  onOpenBackup,
}) => {
  const activeMonth = state.activeReportMonth || 'T10/2026';
  const report = useMemo(
    () => computeMonthlyReport(state, activeMonth),
    [state, activeMonth]
  );

  // Month selector options derived from configs + KOC dates
  const monthOptions = useMemo(() => {
    const set = new Set<string>(['T10/2026', 'T12/2026', 'T01/2027', ...Object.keys(state.monthlyConfigs)]);
    for (const k of state.kocs) {
      if (k.visitMonth) set.add(k.visitMonth);
      if (k.airMonth) set.add(k.airMonth);
      if (k.kpiMonth) set.add(k.kpiMonth);
    }
    return Array.from(set);
  }, [state.monthlyConfigs, state.kocs]);

  // Inline Air Post edit state
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editViews, setEditViews] = useState('');
  const [editLikes, setEditLikes] = useState('');
  const [editComments, setEditComments] = useState('');
  const [editAirDate, setEditAirDate] = useState('');
  const [editPostLink, setEditPostLink] = useState('');

  // Add Redeem row state
  const [showAddRedeem, setShowAddRedeem] = useState(false);
  const [newRdBranch, setNewRdBranch] = useState<BranchName>('Kent');
  const [newRdKoc, setNewRdKoc] = useState('');
  const [newRdCode, setNewRdCode] = useState('');
  const [newRdPrev, setNewRdPrev] = useState('0');
  const [newRdCurr, setNewRdCurr] = useState('1');
  const [newRdNote, setNewRdNote] = useState('');

  const openPostEdit = (koc: KocRecord) => {
    setEditingPostId(koc.id);
    setEditViews(koc.views !== undefined ? String(koc.views) : '');
    setEditLikes(koc.likes !== undefined ? String(koc.likes) : '');
    setEditComments(koc.comments !== undefined ? String(koc.comments) : '');
    setEditAirDate(koc.airDate || '');
    setEditPostLink(koc.postLink || '');
  };

  const savePostEdit = (koc: KocRecord) => {
    const parsedLikes = parseLikesInput(editLikes);
    const nextViews = editViews.trim() === '' ? undefined : Number(editViews);
    const nextComments = editComments.trim() === '' ? undefined : Number(editComments);
    const nextAirDate = editAirDate.trim() || undefined;
    const nextAirMonth = nextAirDate ? deriveMonthFromIsoDate(nextAirDate) : koc.airMonth;

    onUpdateKoc(
      koc.id,
      {
        views: nextViews !== undefined && Number.isFinite(nextViews) ? nextViews : undefined,
        likes: parsedLikes,
        comments:
          nextComments !== undefined && Number.isFinite(nextComments) ? nextComments : undefined,
        airDate: nextAirDate,
        airMonth: nextAirMonth,
        postLink: editPostLink.trim() || koc.postLink,
      },
      `Cập nhật số liệu bài Air ${koc.name} (Like: ${parsedLikes ?? '—'})`
    );
    setEditingPostId(null);
  };

  const handleCreateRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRdKoc.trim()) return;
    onAddRedeem({
      month: activeMonth,
      branch: newRdBranch,
      kocName: newRdKoc.trim(),
      discountCode: newRdCode.trim() || '—',
      prevCumulative: Math.max(0, Number(newRdPrev) || 0),
      currentCumulative: Math.max(0, Number(newRdCurr) || 0),
      note: newRdNote.trim() || undefined,
    });
    setNewRdKoc('');
    setNewRdCode('');
    setNewRdPrev('0');
    setNewRdCurr('1');
    setNewRdNote('');
    setShowAddRedeem(false);
  };

  const { kpis, branchRows, airedPosts, evaluationGroups, rawSourceKocs, redeemRows, redeemByBranch, redeemTotal, momRows, config } =
    report;

  const ocBookings = branchRows
    .filter((r) => r.branch === 'Garden Grove' || r.branch === 'Fountain Valley')
    .reduce((s, r) => s + r.newBookings, 0);
  const seattleKentBookings = branchRows
    .filter((r) => r.branch === 'Kent' || r.branch === 'MLK Seattle')
    .reduce((s, r) => s + r.newBookings, 0);

  const branchAirDist = REPORT_BRANCHES.map((b) => ({
    branch: b,
    count: airedPosts.filter((p) => p.koc.branch === b).length,
  }));

  const kpiOverviewRows: Array<{
    key: keyof MonthlyKpiTargets;
    label: string;
    target: number;
    actual: string;
    pctText: string;
    ok: boolean;
    note: string;
    step?: string;
  }> = [
    {
      key: 'storeVisitsTarget',
      label: '1. KOC thực tế đến store',
      target: kpis.storeVisitsTarget,
      actual: `${kpis.storeVisitsActual} lượt`,
      pctText: `${kpis.storeVisitsPct.toFixed(1)}%`,
      ok: kpis.storeVisitsActual >= kpis.storeVisitsTarget,
      note: `Đã loại trừ ${kpis.rescheduledExcluded} lịch Hẹn lại để tránh đếm trùng`,
    },
    {
      key: 'newBookingsTarget',
      label: '2. Booking chốt mới (Contact List)',
      target: kpis.newBookingsTarget,
      actual: `${kpis.newBookingsActual} KOC`,
      pctText: fmtPct(kpis.newBookingsActual, kpis.newBookingsTarget),
      ok: kpis.newBookingsActual >= kpis.newBookingsTarget,
      note: `Seattle/Kent: ${seattleKentBookings} · OC: ${ocBookings}`,
    },
    {
      key: 'airPostsTarget',
      label: '3. Số bài Air trong tháng',
      target: kpis.airPostsTarget,
      actual: `${kpis.airPostsActual} bài`,
      pctText: fmtPct(kpis.airPostsActual, kpis.airPostsTarget),
      ok: kpis.airPostsActual >= kpis.airPostsTarget,
      note: `Gồm ${kpis.airPostsFromPrevMonth} lịch tháng trước + ${kpis.airPostsFromCurrentMonth} lịch tháng này`,
    },
    {
      key: 'totalViewsTarget',
      label: '4. Tổng Views bài Air',
      target: kpis.totalViewsTarget,
      actual: fmtNum(kpis.totalViews),
      pctText: fmtPct(kpis.totalViews, kpis.totalViewsTarget),
      ok: kpis.totalViews >= kpis.totalViewsTarget,
      note: `Top 3 bài chiếm ${evaluationGroups.top3ViewsPct.toFixed(1)}% (${fmtNum(evaluationGroups.top3ViewsSum)} views)`,
    },
    {
      key: 'avgErTargetPct',
      label: '5. ER trung bình (bài đủ chỉ số)',
      target: kpis.avgErTargetPct,
      actual: kpis.avgErPct !== null ? `${kpis.avgErPct.toFixed(2)}%` : 'Chưa đủ chỉ số',
      pctText:
        kpis.avgErPct !== null && kpis.avgErTargetPct > 0
          ? fmtPct(kpis.avgErPct, kpis.avgErTargetPct)
          : '—',
      ok: kpis.avgErPct !== null && kpis.avgErPct >= kpis.avgErTargetPct,
      step: '0.1',
      note: `Tính trên ${kpis.sufficientErCount} bài đủ chỉ số · Tách riêng ${kpis.hiddenLikeCount} bài ẩn like ('x')`,
    },
    {
      key: 'rawSourcesTarget',
      label: '6. KOC đã trả Raw Sources',
      target: kpis.rawSourcesTarget,
      actual: `${kpis.rawSourcesReturned} KOC`,
      pctText: fmtPct(kpis.rawSourcesReturned, kpis.rawSourcesTarget),
      ok: kpis.rawSourcesReturned >= kpis.rawSourcesTarget,
      note: 'Đã kiểm Cột R = TRUE & lưu kho Drive (Cột S = TRUE)',
    },
    {
      key: 'redeemTarget',
      label: '7. Lượt Redeem mã 15%',
      target: kpis.redeemTarget,
      actual: `${kpis.redeemActual} lượt`,
      pctText: fmtPct(kpis.redeemActual, kpis.redeemTarget),
      ok: kpis.redeemActual >= kpis.redeemTarget,
      note: `Phép trừ lũy kế kỳ này − kỳ trước (Kent ${redeemByBranch.Kent}, MLK ${redeemByBranch['MLK Seattle']})`,
    },
  ];

  return (
    <div className="mr-shell">
      {/* Executive Hero Banner for Sếp */}
      <section className="mr-exec-banner">
        <div className="mr-exec-top">
          <div style={{ flex: 1, minWidth: 280 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
              <span
                style={{
                  padding: '4px 11px',
                  borderRadius: 999,
                  background: 'rgba(197, 224, 99, 0.2)',
                  color: '#c5e063',
                  fontSize: 11.5,
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                }}
              >
                Báo cáo điều hành · Phần Booking KOC
              </span>
              <select
                className="select"
                style={{
                  width: 150,
                  padding: '5px 10px',
                  fontSize: 12.5,
                  fontWeight: 700,
                  background: 'rgba(255,255,255,0.1)',
                  color: '#ffffff',
                  borderColor: 'rgba(255,255,255,0.22)',
                }}
                value={activeMonth}
                onChange={(e) => onChangeReportMonth(e.target.value)}
                aria-label="Chọn tháng báo cáo"
              >
                {monthOptions.map((m) => (
                  <option key={m} value={m} style={{ color: '#1e241e' }}>
                    Kỳ {m}
                  </option>
                ))}
              </select>
            </div>
            <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>
              {config.title}
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#b7c7b9' }}>
              Tổng hợp trực tiếp từ dữ liệu Booking, Bài Air &amp; Redeem — chỉnh sửa mục tiêu KPI hoặc số liệu tại chỗ để cập nhật tức thì.
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <button className="btn btn-lime" onClick={onSwitchToBookingFlow}>
              Vào làm việc Booking (5 bước) <ArrowRight size={15} />
            </button>
            <button
              className="btn"
              style={{
                background: 'rgba(255,255,255,0.1)',
                borderColor: 'rgba(255,255,255,0.2)',
                color: '#f4f7f2',
              }}
              onClick={onSwitchToOverview}
            >
              <Layers size={14} /> Tổng quan vận hành
            </button>
            <button
              className="btn"
              style={{
                background: 'rgba(255,255,255,0.1)',
                borderColor: 'rgba(255,255,255,0.2)',
                color: '#f4f7f2',
              }}
              onClick={onOpenCalendar}
            >
              <CalendarDays size={14} /> Lịch ghé quán
            </button>
            <button
              className="btn"
              style={{
                background: 'rgba(255,255,255,0.1)',
                borderColor: 'rgba(255,255,255,0.2)',
                color: '#f4f7f2',
              }}
              onClick={onOpenBackup}
            >
              <Download size={14} /> JSON / CSV
            </button>
          </div>
        </div>

        {/* 7 Executive KPI Summary Cards */}
        <div className="mr-kpi-cards">
          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>Đến store / KPI</span>
            <div className="mr-kpi-val tabular" style={{ color: '#c5e063' }}>
              {kpis.storeVisitsActual}/{kpis.storeVisitsTarget}
            </div>
            <span style={{ fontSize: 11.5, color: '#86efac' }}>
              Đạt {kpis.storeVisitsPct.toFixed(1)}% · +{kpis.rescheduledExcluded} hẹn lại
            </span>
          </div>

          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>Booking chốt mới</span>
            <div className="mr-kpi-val tabular">{kpis.newBookingsActual}</div>
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>
              KPI {kpis.newBookingsTarget} · S/K {seattleKentBookings} · OC {ocBookings}
            </span>
          </div>

          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>Bài Air trong tháng</span>
            <div className="mr-kpi-val tabular">{kpis.airPostsActual}</div>
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>
              Lịch trước: {kpis.airPostsFromPrevMonth} · Tháng này: {kpis.airPostsFromCurrentMonth}
            </span>
          </div>

          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>Tổng Views</span>
            <div className="mr-kpi-val tabular">{fmtNum(kpis.totalViews)}</div>
            <span style={{ fontSize: 11.5, color: '#fcd37b' }}>
              Top 3 chiếm {evaluationGroups.top3ViewsPct.toFixed(1)}%
            </span>
          </div>

          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>ER TB (đủ chỉ số)</span>
            <div className="mr-kpi-val tabular" style={{ color: '#86efac' }}>
              {kpis.avgErPct !== null ? `${kpis.avgErPct.toFixed(2)}%` : '—'}
            </div>
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>
              {kpis.sufficientErCount} bài đủ · {kpis.hiddenLikeCount} ẩn &apos;x&apos;
            </span>
          </div>

          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>KOC trả Raw Sources</span>
            <div className="mr-kpi-val tabular">{kpis.rawSourcesReturned}</div>
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>
              Mục tiêu {kpis.rawSourcesTarget} bộ lưu Drive
            </span>
          </div>

          <div className="mr-kpi-card">
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>Lượt Redeem (trừ lũy kế)</span>
            <div className="mr-kpi-val tabular">{kpis.redeemActual}</div>
            <span style={{ fontSize: 11.5, color: '#b4c4b6' }}>
              Kent {redeemByBranch.Kent} · MLK {redeemByBranch['MLK Seattle']}
            </span>
          </div>
        </div>
      </section>

      {/* BLOCK 1: Tóm tắt nhanh & Bảng tổng quan KPI Booking + Redeem */}
      <section className="card">
        <div className="mr-section-head">
          <div>
            <span className="mr-section-tag">Khối 1 · Tổng quan KPI</span>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
              Tóm tắt nhanh &amp; Bảng tổng quan KPI Booking + Redeem ({activeMonth})
            </h3>
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Sửa trực tiếp cột Mục tiêu để lưu vào <code>localStorage</code>
          </span>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Hạng mục KPI</th>
                <th style={{ textAlign: 'right' }}>Mục tiêu</th>
                <th style={{ textAlign: 'right' }}>Thực tế</th>
                <th style={{ textAlign: 'right' }}>% Đạt</th>
                <th>Trạng thái</th>
                <th>Ghi chú &amp; Quy tắc tính</th>
              </tr>
            </thead>
            <tbody>
              {kpiOverviewRows.map((row) => (
                <tr key={row.key}>
                  <td style={{ fontWeight: 700 }}>{row.label}</td>
                  <td style={{ textAlign: 'right' }}>
                    <input
                      type="number"
                      step={row.step || '1'}
                      className="mr-inline-input"
                      value={row.target}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val) && val >= 0) {
                          onUpdateTargets(activeMonth, { [row.key]: val });
                        }
                      }}
                    />
                  </td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                    {row.actual}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 700 }}>
                    {row.pctText}
                  </td>
                  <td>
                    <span className={`badge ${row.ok ? 'badge-green' : 'badge-amber'}`}>
                      {row.ok ? '✓ Đạt / Vượt' : 'Theo dõi'}
                    </span>
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* BLOCK 2: Kết quả thực hiện booking theo 4 chi nhánh */}
      <section className="card">
        <div className="mr-section-head">
          <div>
            <span className="mr-section-tag">Khối 2 · 4 Chi nhánh</span>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
              Kết quả thực hiện Booking theo 4 chi nhánh ({activeMonth})
            </h3>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="badge badge-blue tabular">
              Seattle/Kent chốt mới: {seattleKentBookings}
            </span>
            <span className="badge badge-green tabular">
              OC chốt mới: {ocBookings}
            </span>
          </div>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Chi nhánh</th>
                <th>Trạng thái chiến dịch (từ 16/12/2026)</th>
                <th style={{ textAlign: 'right' }}>Dòng lịch</th>
                <th style={{ textAlign: 'right' }}>Thực tế đến</th>
                <th style={{ textAlign: 'right' }}>Hẹn lại không tính</th>
                <th style={{ textAlign: 'right' }}>Booking chốt mới</th>
                <th style={{ textAlign: 'right' }}>Bài Air</th>
                <th>Ghi chú</th>
              </tr>
            </thead>
            <tbody>
              {branchRows.map((row) => (
                <tr key={row.branch}>
                  <td style={{ fontWeight: 700 }}>{row.branch}</td>
                  <td>
                    <span
                      className={`badge ${
                        row.campaignStatus === 'active' ? 'badge-green' : 'badge-amber'
                      }`}
                    >
                      {row.campaignStatus === 'active'
                        ? '🟢 Đang nhận booking mới'
                        : '⏸️ Tạm ngưng mời mới (chỉ hậu kỳ)'}
                    </span>
                  </td>
                  <td className="tabular" style={{ textAlign: 'right' }}>
                    {row.scheduledCount}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                    {row.actualVisits}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right', color: 'var(--amber-text)' }}>
                    {row.rescheduledExcluded}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right', fontWeight: 700 }}>
                    {row.newBookings}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right' }}>
                    {row.airPosts}
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{row.notes}</td>
                </tr>
              ))}
              <tr style={{ background: 'var(--bg-subtle)', fontWeight: 800 }}>
                <td>TỔNG CỘNG 4 CHI NHÁNH</td>
                <td>—</td>
                <td className="tabular" style={{ textAlign: 'right' }}>
                  {branchRows.reduce((s, r) => s + r.scheduledCount, 0)}
                </td>
                <td className="tabular" style={{ textAlign: 'right' }}>
                  {kpis.storeVisitsActual}
                </td>
                <td className="tabular" style={{ textAlign: 'right', color: 'var(--amber-text)' }}>
                  {kpis.rescheduledExcluded}
                </td>
                <td className="tabular" style={{ textAlign: 'right' }}>
                  {kpis.newBookingsActual}
                </td>
                <td className="tabular" style={{ textAlign: 'right' }}>
                  {kpis.airPostsActual}
                </td>
                <td style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>
                  Thực tế đến ({kpis.storeVisitsActual}) không đếm trùng Hẹn lại ({kpis.rescheduledExcluded})
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* BLOCK 3: Kết quả nội dung sau booking & Đánh giá số liệu */}
      <section className="card">
        <div className="mr-section-head">
          <div>
            <span className="mr-section-tag">Khối 3 · Nội dung &amp; Đánh giá số liệu</span>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
              Kết quả bài Air ({kpis.airPostsActual} bài), Raw Sources ({rawSourceKocs.length} KOC) &amp; 5 Nhóm đánh giá
            </h3>
          </div>
          <span className="badge badge-green">
            <TrendingUp size={12} /> ER TB ={' '}
            {kpis.avgErPct !== null ? `${kpis.avgErPct.toFixed(2)}%` : '—'} (trên{' '}
            {kpis.sufficientErCount} bài đủ chỉ số · {kpis.hiddenLikeCount} bài ẩn &apos;x&apos;)
          </span>
        </div>

        {/* Split & Distribution Row */}
        <div className="grid-2" style={{ marginBottom: 16 }}>
          <div className="card-subtle">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
              PHÂN TÁCH NGUỒN LỊCH GHÉ &amp; CHI NHÁNH BÀI AIR
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <span className="badge badge-blue tabular">
                Lịch ghé tháng trước: {kpis.airPostsFromPrevMonth} bài
              </span>
              <span className="badge badge-green tabular">
                Lịch ghé trong tháng ({activeMonth}): {kpis.airPostsFromCurrentMonth} bài
              </span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {branchAirDist.map((b) => (
                <span key={b.branch} className="badge badge-gray tabular">
                  {b.branch}: {b.count} bài
                </span>
              ))}
            </div>
          </div>

          <div className="card-subtle">
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
              CÔNG THỨC ER TRUNG BÌNH (KHÔNG QUY &apos;x&apos; VỀ 0)
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <strong>ER (%) = (Like + Comment) / Views × 100%</strong>. Chỉ tính trung bình cộng trên{' '}
              <strong className="tabular">{kpis.sufficientErCount}</strong> bài đủ chỉ số →{' '}
              <strong className="tabular" style={{ color: 'var(--brand-forest)' }}>
                {kpis.avgErPct !== null ? `${kpis.avgErPct.toFixed(2)}%` : 'Chưa đủ chỉ số'}
              </strong>
              . <strong className="tabular">{kpis.hiddenLikeCount}</strong> bài ẩn like (<code>x</code>) được tách riêng vào nhóm <em>Chưa đủ chỉ số</em>.
            </div>
          </div>
        </div>

        {/* 7-Column Aired Posts Table (with inline edit including 'x' like support) */}
        <h4 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 700 }}>
          Bảng chi tiết bài đã Air trong kỳ {activeMonth} ({airedPosts.length} bài)
        </h4>
        <div className="table-wrap" style={{ marginBottom: 18 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Profile</th>
                <th style={{ textAlign: 'right' }}>Views</th>
                <th style={{ textAlign: 'right' }}>Like</th>
                <th style={{ textAlign: 'right' }}>Cmt</th>
                <th>Địa chỉ</th>
                <th>Air Date</th>
                <th>Link</th>
                <th style={{ textAlign: 'right' }}>ER% / Sửa</th>
              </tr>
            </thead>
            <tbody>
              {airedPosts.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                    Chưa có bài Air nào trong kỳ {activeMonth}.
                  </td>
                </tr>
              ) : (
                airedPosts.map(({ koc, erPct, isHiddenLike, visitMonth }) => {
                  const isEditing = editingPostId === koc.id;
                  return (
                    <tr key={koc.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{koc.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {koc.handle} · Ghé {visitMonth || '—'}
                        </div>
                      </td>
                      <td className="tabular" style={{ textAlign: 'right' }}>
                        {isEditing ? (
                          <input
                            type="number"
                            className="mr-inline-input"
                            value={editViews}
                            onChange={(e) => setEditViews(e.target.value)}
                          />
                        ) : (
                          fmtNum(koc.views)
                        )}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right' }}>
                        {isEditing ? (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <input
                              type="text"
                              className="mr-inline-input"
                              style={{ width: 64 }}
                              value={editLikes}
                              onChange={(e) => setEditLikes(e.target.value)}
                              placeholder="Số hoặc x"
                            />
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: '3px 6px', fontSize: 11 }}
                              onClick={() => setEditLikes('x')}
                              title="Đánh dấu ẩn like ('x')"
                            >
                              x
                            </button>
                          </div>
                        ) : isHiddenLike ? (
                          <span className="badge badge-gray">x</span>
                        ) : (
                          fmtNum(typeof koc.likes === 'number' ? koc.likes : undefined)
                        )}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right' }}>
                        {isEditing ? (
                          <input
                            type="number"
                            className="mr-inline-input"
                            style={{ width: 60 }}
                            value={editComments}
                            onChange={(e) => setEditComments(e.target.value)}
                          />
                        ) : (
                          fmtNum(koc.comments)
                        )}
                      </td>
                      <td>{koc.branch}</td>
                      <td className="tabular">
                        {isEditing ? (
                          <input
                            type="date"
                            className="input"
                            style={{ width: 132, padding: '4px 6px', fontSize: 12 }}
                            value={editAirDate}
                            onChange={(e) => setEditAirDate(e.target.value)}
                          />
                        ) : (
                          koc.airDate || '—'
                        )}
                      </td>
                      <td>
                        {isEditing ? (
                          <input
                            className="input"
                            style={{ minWidth: 160, padding: '4px 6px', fontSize: 12 }}
                            value={editPostLink}
                            onChange={(e) => setEditPostLink(e.target.value)}
                          />
                        ) : koc.postLink ? (
                          <a
                            href={koc.postLink}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              color: 'var(--brand-forest)',
                              fontWeight: 600,
                              fontSize: 12,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            Xem bài <ExternalLink size={11} />
                          </a>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {isEditing ? (
                          <div style={{ display: 'inline-flex', gap: 4 }}>
                            <button className="btn btn-primary btn-sm" onClick={() => savePostEdit(koc)}>
                              Lưu
                            </button>
                            <button className="btn btn-sm" onClick={() => setEditingPostId(null)}>
                              <X size={12} />
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span className={`badge tabular ${erPct !== null ? 'badge-green' : 'badge-gray'}`}>
                              {erPct !== null ? `${erPct.toFixed(2)}%` : 'Ẩn like'}
                            </span>
                            <button
                              className="btn btn-sm"
                              onClick={() => openPostEdit(koc)}
                              title="Sửa số liệu bài Air"
                            >
                              <Pencil size={12} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Raw Sources Returned List */}
        <div className="card-subtle" style={{ marginBottom: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <strong style={{ fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Film size={15} color="var(--brand-forest)" /> Danh sách KOC đã thu Raw Sources ({rawSourceKocs.length} KOC)
            </strong>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              Quy ước Drive: <code>YYYYMMDD - [user_ig] - [chi nhánh]</code>
            </span>
          </div>
          {rawSourceKocs.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Chưa ghi nhận bộ Raw Source nào trong kỳ này.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {rawSourceKocs.map((k) => (
                <div
                  key={k.id}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 9,
                    border: '1px solid var(--border)',
                    background: 'var(--bg-surface)',
                    fontSize: 12,
                  }}
                >
                  <strong>{k.name}</strong> ({k.branch}) ·{' '}
                  <code style={{ fontSize: 11 }}>{buildRawFolderName(k)}</code>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 5 Evaluation Groups */}
        <h4 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 700 }}>
          5 Nhóm đánh giá số liệu hiệu suất nội dung
        </h4>
        <div className="mr-eval-grid">
          {/* Group 1: Top Like hiển thị */}
          <div className="card-subtle">
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
              1. Top Like hiển thị
            </div>
            {evaluationGroups.topLikes.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Chưa có dữ liệu.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {evaluationGroups.topLikes.map((p, i) => (
                  <div key={p.koc.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>
                      {i + 1}. <strong>{p.koc.name}</strong> ({p.koc.branch})
                    </span>
                    <span className="tabular" style={{ fontWeight: 700 }}>
                      {fmtNum(typeof p.koc.likes === 'number' ? p.koc.likes : 0)} likes
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group 2: Top Comment */}
          <div className="card-subtle">
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
              2. Top Comment
            </div>
            {evaluationGroups.topComments.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Chưa có dữ liệu.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {evaluationGroups.topComments.map((p, i) => (
                  <div key={p.koc.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>
                      {i + 1}. <strong>{p.koc.name}</strong> ({p.koc.branch})
                    </span>
                    <span className="tabular" style={{ fontWeight: 700 }}>
                      {fmtNum(p.koc.comments)} cmt
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group 3: Chưa đủ chỉ số (ẩn like) */}
          <div className="card-subtle">
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
              3. Chưa đủ chỉ số (ẩn like &apos;x&apos;: {evaluationGroups.hiddenLikes.length})
            </div>
            {evaluationGroups.hiddenLikes.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Tất cả bài đều đủ chỉ số.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxHeight: 160, overflowY: 'auto' }}>
                {evaluationGroups.hiddenLikes.map((p) => (
                  <div key={p.koc.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                    <span>
                      <strong>{p.koc.name}</strong> ({p.koc.branch})
                    </span>
                    <span className="badge badge-gray tabular">
                      Like: {p.isHiddenLike ? 'x' : '—'} · {fmtNum(p.koc.views)} v
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group 4: Top Views + Top 3 concentration % */}
          <div className="card-subtle">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 8 }}>
              <span style={{ fontWeight: 700, fontSize: 13 }}>4. Top Views</span>
              <span className="badge badge-amber tabular">
                Top 3 chiếm {evaluationGroups.top3ViewsPct.toFixed(1)}% ({fmtNum(evaluationGroups.top3ViewsSum)} views)
              </span>
            </div>
            {evaluationGroups.topViews.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Chưa có dữ liệu.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {evaluationGroups.topViews.map((p, i) => (
                  <div key={p.koc.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>
                      {i + 1}. <strong>{p.koc.name}</strong> ({p.koc.branch})
                    </span>
                    <span className="tabular" style={{ fontWeight: 700 }}>
                      {fmtNum(p.koc.views)} views
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Group 5: Top ER */}
          <div className="card-subtle">
            <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
              5. Top ER% (bài đủ chỉ số)
            </div>
            {evaluationGroups.topEr.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Chưa có bài đủ chỉ số.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {evaluationGroups.topEr.map((p, i) => (
                  <div key={p.koc.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5 }}>
                    <span>
                      {i + 1}. <strong>{p.koc.name}</strong> ({p.koc.branch})
                    </span>
                    <span className="tabular" style={{ fontWeight: 700, color: 'var(--green-text)' }}>
                      {p.erPct !== null ? `${p.erPct.toFixed(2)}%` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* BLOCK 4: Đánh giá hiệu quả, Redeem & Kế hoạch tháng kế tiếp */}
      <section className="card">
        <div className="mr-section-head">
          <div>
            <span className="mr-section-tag">Khối 4 · Redeem, Kết luận &amp; Kế hoạch</span>
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
              Redeem trừ lũy kế, 4 Trụ cột đánh giá, So sánh MoM &amp; 7 KPI tháng kế tiếp
            </h3>
          </div>
          <button className="btn btn-sm btn-primary" onClick={() => setShowAddRedeem((v) => !v)}>
            <Plus size={13} /> Thêm dòng Redeem
          </button>
        </div>

        {/* Cumulative Redeem Table */}
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <strong style={{ fontSize: 14 }}>
              Bảng đối soát Redeem mã 15% (Lũy kế kỳ này − Lũy kế kỳ trước = Thực nhận tháng)
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {REPORT_BRANCHES.map((b) => (
                <span key={b} className="badge badge-gray tabular">
                  {b}: {redeemByBranch[b]}
                </span>
              ))}
              <span className="badge badge-green tabular">Tổng thực nhận: {redeemTotal}</span>
            </div>
          </div>

          {showAddRedeem && (
            <form
              onSubmit={handleCreateRedeem}
              className="card-subtle"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginBottom: 10 }}
            >
              <select
                className="select"
                value={newRdBranch}
                onChange={(e) => setNewRdBranch(e.target.value as BranchName)}
              >
                {REPORT_BRANCHES.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <input
                className="input"
                required
                value={newRdKoc}
                onChange={(e) => setNewRdKoc(e.target.value)}
                placeholder="Tên KOC *"
              />
              <input
                className="input"
                value={newRdCode}
                onChange={(e) => setNewRdCode(e.target.value)}
                placeholder="Mã code (VD: MAYA15)"
              />
              <input
                type="number"
                min={0}
                className="input"
                value={newRdPrev}
                onChange={(e) => setNewRdPrev(e.target.value)}
                placeholder="LK kỳ trước"
              />
              <input
                type="number"
                min={0}
                className="input"
                value={newRdCurr}
                onChange={(e) => setNewRdCurr(e.target.value)}
                placeholder="LK kỳ này"
              />
              <input
                className="input"
                value={newRdNote}
                onChange={(e) => setNewRdNote(e.target.value)}
                placeholder="Ghi chú"
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="submit" className="btn btn-primary btn-sm">
                  <CheckCircle2 size={13} /> Lưu
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setShowAddRedeem(false)}>
                  Hủy
                </button>
              </div>
            </form>
          )}

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>KOC</th>
                  <th>Chi nhánh</th>
                  <th>Code 15%</th>
                  <th style={{ textAlign: 'right' }}>Lũy kế kỳ trước</th>
                  <th style={{ textAlign: 'right' }}>Lũy kế kỳ này</th>
                  <th style={{ textAlign: 'right' }}>Thực nhận tháng</th>
                  <th>Ghi chú</th>
                  <th style={{ textAlign: 'right' }}>Xóa</th>
                </tr>
              </thead>
              <tbody>
                {redeemRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>
                      Chưa có dòng Redeem nào cho kỳ {activeMonth}.
                    </td>
                  </tr>
                ) : (
                  redeemRows.map((rd) => (
                    <tr key={rd.id}>
                      <td style={{ fontWeight: 700 }}>{rd.kocName}</td>
                      <td>{rd.branch}</td>
                      <td>
                        <code>{rd.discountCode || '—'}</code>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <input
                          type="number"
                          min={0}
                          className="mr-inline-input"
                          value={rd.prevCumulative}
                          onChange={(e) =>
                            onUpdateRedeem(rd.id, {
                              prevCumulative: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <input
                          type="number"
                          min={0}
                          className="mr-inline-input"
                          value={rd.currentCumulative}
                          onChange={(e) =>
                            onUpdateRedeem(rd.id, {
                              currentCumulative: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                        />
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 800, color: 'var(--green-text)' }}>
                        {rd.monthlyActual}
                      </td>
                      <td>
                        <input
                          className="mr-inline-text"
                          value={rd.note || ''}
                          onChange={(e) => onUpdateRedeem(rd.id, { note: e.target.value })}
                          placeholder="Ghi chú đối soát..."
                        />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => onDeleteRedeem(rd.id)}
                          title="Xóa dòng Redeem"
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* 4 Conclusion Pillars */}
        <h4 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 700 }}>
          4 Trụ cột kết luận hiệu quả
        </h4>
        <div className="mr-pillar-grid" style={{ marginBottom: 20 }}>
          {config.pillars.map((pil) => (
            <div key={pil.id} className="card-subtle">
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--brand-forest)', marginBottom: 6 }}>
                {pil.title}
              </div>
              <p style={{ margin: '0 0 8px', fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {pil.summary}
              </p>
              <div className="mr-pillar-highlight">{pil.highlight}</div>
            </div>
          ))}
        </div>

        {/* MoM Comparison + Staff & Notes */}
        <div className="grid-2" style={{ marginBottom: 20 }}>
          <div>
            <h4 style={{ margin: '0 0 10px', fontSize: 14.5, fontWeight: 700 }}>
              <BarChart3 size={15} style={{ verticalAlign: -2, marginRight: 5 }} />
              So sánh Tháng trước vs {activeMonth} (MoM)
            </h4>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Chỉ số</th>
                    <th style={{ textAlign: 'right' }}>Tháng trước</th>
                    <th style={{ textAlign: 'right' }}>{activeMonth}</th>
                    <th style={{ textAlign: 'right' }}>Chênh lệch</th>
                  </tr>
                </thead>
                <tbody>
                  {momRows.map((m) => (
                    <tr key={m.key}>
                      <td style={{ fontWeight: 600 }}>{m.label}</td>
                      <td className="tabular" style={{ textAlign: 'right' }}>
                        {m.prevValue !== null ? `${fmtNum(m.prevValue)}${m.unit === '%' ? '%' : ''}` : '—'}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {m.currentValue !== null ? `${fmtNum(m.currentValue)}${m.unit === '%' ? '%' : ''}` : '—'}
                      </td>
                      <td className="tabular" style={{ textAlign: 'right' }}>
                        {m.delta !== null ? (
                          <span className={`badge ${m.delta >= 0 ? 'badge-green' : 'badge-red'}`}>
                            {m.delta >= 0 ? '+' : ''}
                            {m.delta}
                            {m.deltaPct !== null ? ` (${m.deltaPct >= 0 ? '+' : ''}${m.deltaPct}%)` : ''}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="card-subtle">
              <h4 style={{ margin: '0 0 10px', fontSize: 14, fontWeight: 700 }}>
                <Users size={15} style={{ verticalAlign: -2, marginRight: 5 }} />
                Phân công nhân sự Booking · Content · Lead
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {config.staffAssignments.map((st) => (
                  <div
                    key={st.name}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 9,
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface)',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>
                      {st.name} <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>· {st.role}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {st.responsibilities}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card-subtle">
              <h4 style={{ margin: '0 0 8px', fontSize: 14, fontWeight: 700 }}>
                Lưu ý vận hành kỳ {activeMonth}
              </h4>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                {config.operationalNotes.map((note, idx) => (
                  <li key={idx}>{note}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* 7 Next-Month KPIs (Inline Editable) */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h4 style={{ margin: 0, fontSize: 14.5, fontWeight: 700 }}>
              7 KPI Mục tiêu tháng kế tiếp ({config.nextMonthKpis.length} hạng mục — sửa trực tiếp)
            </h4>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Tự động lưu vào <code>localStorage</code>
            </span>
          </div>
          {config.nextMonthKpis.length === 0 ? (
            <div className="card-subtle" style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Chưa có danh sách KPI mục tiêu tháng kế tiếp cho kỳ {activeMonth}.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Hạng mục KPI</th>
                    <th>Mục tiêu đề xuất</th>
                    <th>Phụ trách</th>
                    <th>Ghi chú triển khai</th>
                  </tr>
                </thead>
                <tbody>
                  {config.nextMonthKpis.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <input
                          className="mr-inline-text"
                          style={{ fontWeight: 700 }}
                          value={item.label}
                          onChange={(e) =>
                            onUpdateNextMonthKpi(activeMonth, item.id, { label: e.target.value })
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="mr-inline-text"
                          value={item.target}
                          onChange={(e) =>
                            onUpdateNextMonthKpi(activeMonth, item.id, { target: e.target.value })
                          }
                        />
                      </td>
                      <td style={{ width: 140 }}>
                        <input
                          className="mr-inline-text"
                          value={item.owner}
                          onChange={(e) =>
                            onUpdateNextMonthKpi(activeMonth, item.id, { owner: e.target.value })
                          }
                        />
                      </td>
                      <td>
                        <input
                          className="mr-inline-text"
                          value={item.note}
                          onChange={(e) =>
                            onUpdateNextMonthKpi(activeMonth, item.id, { note: e.target.value })
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
