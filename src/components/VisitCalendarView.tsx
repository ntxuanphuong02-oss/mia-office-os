import React, { useMemo, useState } from 'react';
import {
  Search,
  Copy,
  CheckCircle2,
  Store,
  Mail,
  ExternalLink,
  Video,
  Film,
  Lock,
  AlertTriangle,
  Pencil,
  ChevronDown,
  ChevronRight,
  Plus,
  X,
  Link2,
  Camera,
} from 'lucide-react';
import { BranchName, KocRecord, VisitOutcome } from '../types/booking';
import { MIA_LINKS } from '../data/seedData';
import {
  buildFollowUpDmDraft,
  buildLivePortalUrl,
  buildRawFolderName,
  buildStoreNoticeText,
  daysSinceVisit,
  deriveMonthFromIsoDate,
  getBranchOffer,
  getVisitMonth,
  isBranchPausedForNewBooking,
  isOverduePost,
  isWorkCompleted,
  needs7DayPerformanceShot,
  parseLikesInput,
} from '../utils/scoring';

interface VisitCalendarViewProps {
  kocs: KocRecord[];
  onUpdateKoc: (id: string, patch: Partial<KocRecord>, auditAction?: string) => void;
  onAddVisit: (payload: {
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
  }) => void;
  onPreviewKocPortal: (kocCode: string) => void;
  onNotify: (msg: string) => void;
}

const WEEK_OPTIONS = ['W1', 'W2', 'W3', 'W4', 'W5'];
const BASE_MONTH_OPTIONS = ['T09/2026', 'T10/2026', 'T11/2026', 'T12/2026', 'T01/2027', 'T02/2027'];

type StatusTab = 'all' | 'wait_post' | 'wait_raw' | 'wait_video_air' | 'done';

export const VisitCalendarView: React.FC<VisitCalendarViewProps> = ({
  kocs,
  onUpdateKoc,
  onAddVisit,
  onPreviewKocPortal,
  onNotify,
}) => {
  const [selectedWeek, setSelectedWeek] = useState<string>('ALL');
  const [selectedMonth, setSelectedMonth] = useState<string>('T12/2026');
  const [selectedBranch, setSelectedBranch] = useState<'ALL' | BranchName>('ALL');
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [query, setQuery] = useState('');
  const [collapsedWeeks, setCollapsedWeeks] = useState<Record<string, boolean>>({});
  const [postDrafts, setPostDrafts] = useState<Record<string, string>>({});

  // Modal: Sửa chỉ số & Thông tin KOC
  const [editId, setEditId] = useState<string | null>(null);
  const [eAirDate, setEAirDate] = useState('');
  const [ePostLink, setEPostLink] = useState('');
  const [eFollowDone, setEFollowDone] = useState(false);
  const [eViews, setEViews] = useState('');
  const [eLikes, setELikes] = useState('');
  const [eComments, setEComments] = useState('');
  const [eKocReply, setEKocReply] = useState('');
  const [eNotes, setENotes] = useState('');

  // Modal: Thêm lịch ghé mới
  const [showAdd, setShowAdd] = useState(false);
  const [nName, setNName] = useState('');
  const [nHandle, setNHandle] = useState('');
  const [nBranch, setNBranch] = useState<BranchName>('Garden Grove');
  const [nOffer, setNOffer] = useState('3 drinks + 1 food item');
  const [nWeek, setNWeek] = useState('W1');
  const [nMonth, setNMonth] = useState('T01/2027');
  const [nDate, setNDate] = useState('2027-01-04');
  const [nTime, setNTime] = useState('14:30');
  const [nEmail, setNEmail] = useState('');
  const [nPhone, setNPhone] = useState('');
  const [nRaw, setNRaw] = useState(true);

  const booked = useMemo(
    () => kocs.filter((k) => k.isBooked || Boolean(k.visitDate)),
    [kocs]
  );

  const monthOptions = useMemo(() => {
    const set = new Set<string>(BASE_MONTH_OPTIONS);
    for (const k of booked) {
      if (k.kpiMonth) set.add(k.kpiMonth);
      if (k.visitMonth) set.add(k.visitMonth);
      if (k.airMonth) set.add(k.airMonth);
    }
    return Array.from(set);
  }, [booked]);

  // Base scope filtered by Month / Week / Branch (for accurate tab counts)
  const scopedByPeriod = useMemo(() => {
    return booked
      .filter(
        (k) =>
          selectedMonth === 'ALL' ||
          getVisitMonth(k) === selectedMonth ||
          (k.kpiMonth || 'T12/2026') === selectedMonth
      )
      .filter((k) => selectedWeek === 'ALL' || (k.kpiWeek || 'W4') === selectedWeek)
      .filter((k) => selectedBranch === 'ALL' || k.branch === selectedBranch);
  }, [booked, selectedMonth, selectedWeek, selectedBranch]);

  const counts = useMemo(
    () => ({
      all: scopedByPeriod.length,
      wait_post: scopedByPeriod.filter((k) => !k.postLink && k.visitOutcome !== 'Hủy').length,
      wait_raw: scopedByPeriod.filter((k) => k.agreedRawSource && !k.returnedRawSource).length,
      wait_video_air: scopedByPeriod.filter((k) => !k.videoAirSaved).length,
      done: scopedByPeriod.filter(isWorkCompleted).length,
    }),
    [scopedByPeriod]
  );

  const progressPct =
    counts.all > 0 ? Math.round((counts.done / counts.all) * 100) : 0;

  const visible = useMemo(() => {
    return scopedByPeriod
      .filter((k) => {
        if (statusTab === 'wait_post') return !k.postLink && k.visitOutcome !== 'Hủy';
        if (statusTab === 'wait_raw') return k.agreedRawSource && !k.returnedRawSource;
        if (statusTab === 'wait_video_air') return !k.videoAirSaved;
        if (statusTab === 'done') return isWorkCompleted(k);
        return true;
      })
      .filter((k) => {
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return (
          k.name.toLowerCase().includes(q) ||
          k.handle.toLowerCase().includes(q) ||
          (k.kocCode || '').toLowerCase().includes(q) ||
          (k.email || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.visitDate || '').localeCompare(a.visitDate || ''));
  }, [scopedByPeriod, statusTab, query]);

  const groupedByWeek = useMemo(() => {
    const map = new Map<string, KocRecord[]>();
    for (const k of visible) {
      const wk = `${k.kpiWeek || 'W4'} · ${k.kpiMonth || 'T12/2026'}`;
      if (!map.has(wk)) map.set(wk, []);
      map.get(wk)!.push(k);
    }
    return Array.from(map.entries());
  }, [visible]);

  const copy = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    onNotify(`Đã copy ${label}`);
  };

  const openEdit = (koc: KocRecord) => {
    setEditId(koc.id);
    setEAirDate(koc.airDate || '');
    setEPostLink(koc.postLink || '');
    setEFollowDone(Boolean(koc.followUpDone));
    setEViews(koc.views !== undefined ? String(koc.views) : '');
    setELikes(koc.likes !== undefined ? String(koc.likes) : '');
    setEComments(koc.comments !== undefined ? String(koc.comments) : '');
    setEKocReply(koc.kocReplyUniqueCount !== undefined ? String(koc.kocReplyUniqueCount) : '');
    setENotes(koc.notes || '');
  };

  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editId) return;
    const target = kocs.find((k) => k.id === editId);
    if (!target) return;
    const parsedLikes = parseLikesInput(eLikes);
    const trimmedAir = eAirDate.trim() || undefined;
    onUpdateKoc(
      target.id,
      {
        airDate: trimmedAir,
        airMonth: trimmedAir ? deriveMonthFromIsoDate(trimmedAir) || target.airMonth : target.airMonth,
        postLink: ePostLink.trim() || undefined,
        followUpDone: eFollowDone,
        views: eViews.trim() === '' ? undefined : Number(eViews),
        likes: parsedLikes,
        comments: eComments.trim() === '' ? undefined : Number(eComments),
        kocReplyUniqueCount: eKocReply.trim() === '' ? undefined : Number(eKocReply),
        notes: eNotes,
        updatedToday: true,
      },
      `Cập nhật chỉ số ${target.name} (Views: ${eViews || '—'}, Like: ${parsedLikes ?? '—'}, KOC Reply: ${eKocReply || '—'})`
    );
    setEditId(null);
  };

  const submitNewVisit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nName.trim()) return;
    if (isBranchPausedForNewBooking(nBranch)) {
      onNotify('⏸️ Seattle/Kent tạm ngưng booking mới từ 16/12/2026 — chỉ xử lý hậu kỳ');
      return;
    }
    const syncedMonth = deriveMonthFromIsoDate(nDate) || nMonth;
    onAddVisit({
      name: nName.trim(),
      handle: nHandle.trim(),
      branch: nBranch,
      offer: nOffer,
      visitDate: nDate,
      visitTime: nTime,
      kpiWeek: nWeek,
      kpiMonth: syncedMonth,
      email: nEmail.trim(),
      phone: nPhone.trim(),
      agreedRawSource: nRaw,
    });
    if (selectedMonth !== 'ALL' && selectedMonth !== syncedMonth) {
      setSelectedMonth(syncedMonth);
    }
    if (selectedWeek !== 'ALL' && selectedWeek !== nWeek) {
      setSelectedWeek(nWeek);
    }
    if (selectedBranch !== 'ALL' && selectedBranch !== nBranch) {
      setSelectedBranch(nBranch);
    }
    setNName('');
    setNHandle('');
    setNEmail('');
    setNPhone('');
    setShowAdd(false);
  };

  const editKoc = kocs.find((k) => k.id === editId) || null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Clean Top Card: Progress Bar + Dropdown Filters (W1, W2, W3, W4...) */}
      <div className="card" style={{ padding: '16px 20px' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
              Lịch ghé quán &amp; Theo dõi KOC theo Tuần (VISIT CALENDAR)
            </h2>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
              Chọn tuần <strong>W1, W2, W3, W4...</strong> để theo dõi trạng thái ghé, Email, Báo
              Store, Post Link, Video Air &amp; Raw Source.
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              className="btn btn-sm"
              href={MIA_LINKS.visitCalendarTab}
              target="_blank"
              rel="noreferrer"
            >
              Mở Sheet VISIT CALENDAR <ExternalLink size={12} />
            </a>
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}>
              <Plus size={14} /> Thêm lịch ghé
            </button>
          </div>
        </div>

        {/* Filter Row: Search + Month Dropdown + Week Dropdown (W1, W2, W3...) + Branch Dropdown */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(200px, 1.4fr) repeat(3, minmax(150px, 1fr))',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              style={{ position: 'absolute', left: 11, top: 10, color: 'var(--text-muted)' }}
            />
            <input
              className="input"
              style={{ paddingLeft: 33 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tên KOC, @IG, mã O-..., email..."
            />
          </div>

          <select
            className="select"
            value={selectedWeek}
            onChange={(e) => setSelectedWeek(e.target.value)}
            aria-label="Chọn tuần W1, W2, W3, W4"
          >
            <option value="ALL">Tất cả tuần ({booked.length})</option>
            {WEEK_OPTIONS.map((w) => {
              const cnt = booked.filter((k) => (k.kpiWeek || 'W4') === w).length;
              return (
                <option key={w} value={w}>
                  Tuần {w} ({cnt} KOC)
                </option>
              );
            })}
          </select>

          <select
            className="select"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Chọn tháng"
          >
            <option value="ALL">Tất cả tháng</option>
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                Tháng {m}
              </option>
            ))}
          </select>

          <select
            className="select"
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value as 'ALL' | BranchName)}
            aria-label="Chọn chi nhánh"
          >
            <option value="ALL">Tất cả chi nhánh</option>
            <option value="Garden Grove">Garden Grove (OC)</option>
            <option value="Fountain Valley">Fountain Valley (OC)</option>
            <option value="MLK Seattle">MLK Seattle</option>
            <option value="Kent">Kent</option>
            <option value="Atlanta">Atlanta</option>
          </select>
        </div>

        {/* Calm Completion Bar + 5 Clean Status Tabs */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div className="tab-pills">
            {(
              [
                ['all', `Tất cả (${counts.all})`],
                ['wait_post', `Chờ đăng bài (${counts.wait_post})`],
                ['wait_raw', `Chờ Raw (${counts.wait_raw})`],
                ['wait_video_air', `Chưa lưu Video Air (${counts.wait_video_air})`],
                ['done', `Hoàn thành (${counts.done})`],
              ] as [StatusTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                className={`tab-pill ${statusTab === k ? 'active' : ''}`}
                onClick={() => setStatusTab(k)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 210 }}>
            <div
              style={{
                flex: 1,
                height: 7,
                borderRadius: 999,
                background: 'var(--bg-subtle)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progressPct}%`,
                  height: '100%',
                  background: '#2e5a42',
                  borderRadius: 999,
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
            <span className="tabular" style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap' }}>
              {counts.done}/{counts.all} ({progressPct}%)
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible Weekly Sections (Clean 2D Office Style) */}
      {groupedByWeek.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)' }}>
          Không có lịch ghé nào khớp bộ lọc hiện tại (Tuần {selectedWeek}).
        </div>
      ) : (
        groupedByWeek.map(([weekGroup, items]) => {
          const doneCount = items.filter(isWorkCompleted).length;
          const isCollapsed = Boolean(collapsedWeeks[weekGroup]);
          return (
            <div key={weekGroup} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {/* Serene Week Section Header */}
              <button
                onClick={() => setCollapsedWeeks((p) => ({ ...p, [weekGroup]: !p[weekGroup] }))}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '9px 14px',
                  borderRadius: 11,
                  border: '1px solid var(--border)',
                  borderLeft: '4px solid var(--brand-forest)',
                  background: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  fontFamily: 'inherit',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                  Tuần {weekGroup}
                </span>
                <span className="badge badge-green tabular">
                  {doneCount} / {items.length} hoàn thành
                </span>
              </button>

              {!isCollapsed &&
                items.map((koc) => {
                  const done = isWorkCompleted(koc);
                  const overdue = isOverduePost(koc);
                  const elapsed = daysSinceVisit(koc.visitDate);
                  const shot7d = needs7DayPerformanceShot(koc);
                  const postVal = postDrafts[koc.id] ?? koc.postLink ?? '';

                  return (
                    <div
                      key={koc.id}
                      className="card"
                      style={{
                        padding: '16px 20px',
                        borderColor: overdue ? 'rgba(180, 35, 24, 0.35)' : 'var(--border)',
                      }}
                    >
                      {/* Top Header: Identity + Metadata + Clean Status Pill */}
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: 10,
                          marginBottom: 12,
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            {koc.kocCode && (
                              <span className="badge badge-green tabular">{koc.kocCode}</span>
                            )}
                            <strong style={{ fontSize: 15.5 }}>{koc.name}</strong>
                            <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                              {koc.handle}
                            </span>
                            {overdue && (
                              <span className="badge badge-red">
                                <AlertTriangle size={11} /> Quá hạn {elapsed} ngày chưa Air
                              </span>
                            )}
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 12,
                              fontSize: 12.5,
                              color: 'var(--text-secondary)',
                              marginTop: 4,
                            }}
                          >
                            <span>
                              <strong>{koc.branch}</strong> ({koc.offer}
                              {koc.discountCode ? ` · ${koc.discountCode}` : ''})
                            </span>
                            <span>
                              Ghé: <strong>{koc.visitDate || 'TBD'}</strong> ({koc.visitTime || 'TBD'})
                              {elapsed !== null && elapsed >= 0 ? ` · ${elapsed} ngày` : ''}
                            </span>
                            {koc.email && (
                              <button
                                onClick={() => copy(koc.email!, `email ${koc.email}`)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  padding: 0,
                                  color: 'var(--brand-forest)',
                                  fontFamily: 'inherit',
                                  fontSize: 12.5,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {koc.email} (copy)
                              </button>
                            )}
                            {koc.portalOpenedAt && (
                              <span style={{ color: 'var(--green-text)', fontWeight: 600 }}>
                                <Link2 size={12} style={{ verticalAlign: -2, marginRight: 3 }} />
                                Đã mở Portal ({koc.portalOpenedAt})
                              </span>
                            )}
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {koc.views !== undefined && (
                            <span className="badge badge-blue tabular">
                              {koc.views.toLocaleString()} views · Like:{' '}
                              {koc.likes === 'x' ? 'x' : koc.likes ?? '—'} · Reply{' '}
                              {koc.kocReplyUniqueCount ?? 0}
                            </span>
                          )}
                          {shot7d.due && (
                            <span className="badge badge-amber">
                              <Camera size={11} /> Cần Screenshot 7d ({shot7d.daysSinceAir}d)
                            </span>
                          )}
                          <span className={`badge ${done ? 'badge-green' : 'badge-amber'}`}>
                            {done ? '✓ Hoàn thành' : 'Đang theo dõi'}
                          </span>
                        </div>
                      </div>

                      {/* Middle Row: Clean Control Bar (Week + Visit + Mail + Store + Raw + Edit Metrics) */}
                      <div
                        className="card-subtle"
                        style={{
                          padding: '9px 12px',
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: 8,
                          marginBottom: 12,
                        }}
                      >
                        <select
                          className="select"
                          style={{ width: 92, padding: '5px 8px', fontSize: 12.5, fontWeight: 700 }}
                          value={koc.kpiWeek || 'W4'}
                          title="Chuyển tuần KPI Week (W1..W5)"
                          onChange={(e) =>
                            onUpdateKoc(
                              koc.id,
                              { kpiWeek: e.target.value, updatedToday: true },
                              `Chuyển ${koc.name} sang tuần ${e.target.value}`
                            )
                          }
                        >
                          {WEEK_OPTIONS.map((w) => (
                            <option key={w} value={w}>
                              {w}
                            </option>
                          ))}
                        </select>

                        <select
                          className="select"
                          style={{ width: 132, padding: '5px 8px', fontSize: 12.5 }}
                          value={koc.visitOutcome}
                          onChange={(e) =>
                            onUpdateKoc(
                              koc.id,
                              { visitOutcome: e.target.value as VisitOutcome, updatedToday: true },
                              `${koc.name}: đổi trạng thái ghé → ${e.target.value}`
                            )
                          }
                        >
                          <option value="Chờ visit">Chờ visit</option>
                          <option value="Đã đến">✓ Đã đến</option>
                          <option value="Hẹn lại">Hẹn lại</option>
                          <option value="Hủy">Hủy</option>
                        </select>

                        <button
                          className={`btn btn-sm ${
                            koc.mailStatus === 'CONFIRMED' ? 'btn-primary' : ''
                          }`}
                          onClick={() => {
                            const next =
                              koc.mailStatus === 'Chưa gửi'
                                ? 'Đã gửi - Chờ reply'
                                : koc.mailStatus === 'Đã gửi - Chờ reply'
                                  ? 'CONFIRMED'
                                  : 'Chưa gửi';
                            onUpdateKoc(
                              koc.id,
                              { mailStatus: next, updatedToday: true },
                              `${koc.name}: Mail → ${next}`
                            );
                          }}
                        >
                          <Mail size={12} /> Mail: {koc.mailStatus}
                        </button>

                        <button
                          className={`btn btn-sm ${
                            koc.storeStatus === 'Đã báo' ? 'btn-primary' : ''
                          }`}
                          disabled={koc.mailStatus !== 'CONFIRMED' && koc.storeStatus !== 'Đã báo'}
                          title={
                            koc.mailStatus !== 'CONFIRMED' && koc.storeStatus !== 'Đã báo'
                              ? 'Chờ KOC reply CONFIRMED email trước khi báo Store'
                              : 'Cập nhật trạng thái báo Store'
                          }
                          onClick={() => {
                            const next = koc.storeStatus === 'Đã báo' ? 'Chưa báo' : 'Đã báo';
                            onUpdateKoc(
                              koc.id,
                              { storeStatus: next, updatedToday: true },
                              `${koc.name}: Store → ${next}`
                            );
                          }}
                        >
                          <Store size={12} /> Store: {koc.storeStatus}
                        </button>

                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            const nextRaw = !koc.agreedRawSource;
                            onUpdateKoc(
                              koc.id,
                              {
                                agreedRawSource: nextRaw,
                                contentStorage: nextRaw ? 'Đang chờ raw' : 'Không trả raw',
                              },
                              `${koc.name}: Thỏa thuận Raw (Cột R) → ${nextRaw ? 'Có' : 'Không'}`
                            );
                          }}
                        >
                          <Film size={12} /> Raw (R): {koc.agreedRawSource ? 'Có' : 'Không'}
                        </button>

                        <button
                          className="btn btn-sm"
                          style={{ marginLeft: 'auto' }}
                          onClick={() => openEdit(koc)}
                        >
                          <Pencil size={12} /> Sửa &amp; Chỉ số
                        </button>
                      </div>

                      {/* Bottom Row: Post Link + Video Air + Raw + Quick Copy Actions */}
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <input
                          className="input"
                          style={{ flex: 1, minWidth: 220, padding: '6px 10px', fontSize: 12.5 }}
                          value={postVal}
                          onChange={(e) =>
                            setPostDrafts((p) => ({ ...p, [koc.id]: e.target.value }))
                          }
                          placeholder="Dán Post Link bài Air..."
                        />
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            if (!postVal.trim()) return;
                            const nextAirDate = koc.airDate || '2026-12-30';
                            onUpdateKoc(
                              koc.id,
                              {
                                postLink: postVal.trim(),
                                airDate: nextAirDate,
                                airMonth: deriveMonthFromIsoDate(nextAirDate) || koc.airMonth,
                              },
                              `Lưu Post Link bài Air cho ${koc.name}`
                            );
                          }}
                        >
                          Lưu Link
                        </button>

                        <button
                          className={`btn btn-sm ${koc.performanceScreenshot7d ? 'btn-primary' : ''}`}
                          onClick={() =>
                            onUpdateKoc(
                              koc.id,
                              { performanceScreenshot7d: !koc.performanceScreenshot7d },
                              `${koc.name}: Screenshot 7d → ${!koc.performanceScreenshot7d ? 'Đã thu' : 'Chưa thu'}`
                            )
                          }
                          title="Đánh dấu thu screenshot hiệu suất tại mốc 7 ngày sau Air"
                        >
                          <Camera size={12} /> {koc.performanceScreenshot7d ? '✓ SS 7d' : 'SS 7d'}
                        </button>

                        <button
                          className={`btn btn-sm ${koc.videoAirSaved ? 'btn-primary' : ''}`}
                          onClick={() =>
                            onUpdateKoc(
                              koc.id,
                              { videoAirSaved: !koc.videoAirSaved },
                              `${koc.name}: ${
                                !koc.videoAirSaved ? 'Đã lưu Kho Video Air' : 'Bỏ lưu Video Air'
                              }`
                            )
                          }
                        >
                          <Video size={12} /> {koc.videoAirSaved ? '✓ Video Air' : 'Lưu Video Air'}
                        </button>

                        {koc.agreedRawSource ? (
                          <button
                            className={`btn btn-sm ${koc.returnedRawSource ? 'btn-primary' : ''}`}
                            onClick={() =>
                              onUpdateKoc(
                                koc.id,
                                {
                                  returnedRawSource: !koc.returnedRawSource,
                                  contentStorage: !koc.returnedRawSource
                                    ? 'Đã lưu kho'
                                    : 'Đang chờ raw',
                                },
                                `${koc.name}: ${
                                  !koc.returnedRawSource
                                    ? `Đã Up Raw (${buildRawFolderName(koc)})`
                                    : 'Đổi lại chờ Raw'
                                }`
                              )
                            }
                          >
                            <Film size={12} /> {koc.returnedRawSource ? '✓ Đã thu Raw' : 'Thu Raw'}
                          </button>
                        ) : (
                          <span className="badge badge-gray" title="Cột R = FALSE">
                            <Lock size={10} /> Không thu Raw
                          </span>
                        )}

                        <div
                          style={{
                            display: 'inline-flex',
                            gap: 6,
                            marginLeft: 'auto',
                            flexWrap: 'wrap',
                          }}
                        >
                          <button
                            className="btn btn-sm"
                            onClick={() => copy(buildFollowUpDmDraft(koc), `tin nhắc DM ${koc.name}`)}
                          >
                            <Copy size={12} /> Copy DM
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              const liveUrl = buildLivePortalUrl(koc);
                              copy(liveUrl, `Link Portal ${koc.name} (${liveUrl})`);
                            }}
                            title="Copy link Portal chạy thật để gửi KOC"
                          >
                            <Copy size={12} /> Copy Portal
                          </button>
                          <button
                            className="btn btn-sm"
                            onClick={() => onPreviewKocPortal(koc.kocCode || koc.id)}
                            title="Mở ngay giao diện KOC Portal"
                          >
                            <Link2 size={12} /> Mở Portal
                          </button>
                          <button
                            className="btn btn-sm"
                            disabled={koc.mailStatus !== 'CONFIRMED'}
                            title={
                              koc.mailStatus !== 'CONFIRMED'
                                ? 'Chờ KOC reply CONFIRMED email trước khi báo Store'
                                : 'Copy tin nhắn báo Store'
                            }
                            onClick={() => copy(buildStoreNoticeText(koc), `tin báo Store ${koc.branch}`)}
                          >
                            Báo Store
                          </button>
                          <a
                            className="btn btn-sm"
                            href={koc.profileUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="Mở Instagram KOC"
                          >
                            IG <ExternalLink size={11} />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
            </div>
          );
        })
      )}

      {/* Modal: Sửa KOC & Chỉ số */}
      {editKoc && (
        <div className="modal-backdrop" onClick={() => setEditId(null)}>
          <div className="modal-box" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>
                Sửa KOC &amp; Chỉ số — {editKoc.name} ({editKoc.kocCode || editKoc.handle})
              </h3>
              <button className="btn btn-sm" onClick={() => setEditId(null)}>
                <X size={15} />
              </button>
            </div>
            <form onSubmit={saveEdit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Ngày Air bài
                  </label>
                  <input type="date" className="input" value={eAirDate} onChange={(e) => setEAirDate(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Follow-up Done
                  </label>
                  <select
                    className="select"
                    value={eFollowDone ? 'done' : 'pending'}
                    onChange={(e) => setEFollowDone(e.target.value === 'done')}
                  >
                    <option value="pending">Chưa xong</option>
                    <option value="done">Done</option>
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Post Link
                </label>
                <input className="input" value={ePostLink} onChange={(e) => setEPostLink(e.target.value)} />
              </div>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Tổng Views
                  </label>
                  <input type="number" className="input" value={eViews} onChange={(e) => setEViews(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Tổng Likes (nhập số hoặc &apos;x&apos;)
                  </label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      className="input"
                      value={eLikes}
                      onChange={(e) => setELikes(e.target.value)}
                      placeholder="VD: 245 hoặc x"
                    />
                    <button
                      type="button"
                      className={`btn btn-sm ${eLikes.trim().toLowerCase() === 'x' ? 'btn-primary' : ''}`}
                      onClick={() => setELikes('x')}
                    >
                      Ẩn (&apos;x&apos;)
                    </button>
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    Tổng Comments
                  </label>
                  <input type="number" className="input" value={eComments} onChange={(e) => setEComments(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                    KOC Reply Cmt (1 tk = 1 lượt)
                  </label>
                  <input type="number" className="input" value={eKocReply} onChange={(e) => setEKocReply(e.target.value)} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
                  Ghi chú
                </label>
                <textarea className="textarea" style={{ minHeight: 68 }} value={eNotes} onChange={(e) => setENotes(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setEditId(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary">
                  <CheckCircle2 size={14} /> Lưu chỉ số
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Thêm lịch ghé mới (chọn W1..W5, Chi nhánh, Offer, Portal Link) */}
      {showAdd && (
        <div className="modal-backdrop" onClick={() => setShowAdd(false)}>
          <div className="modal-box" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Thêm lịch ghé mới &amp; Tạo Link Portal</h3>
              <button className="btn btn-sm" onClick={() => setShowAdd(false)}>
                <X size={15} />
              </button>
            </div>
            <form onSubmit={submitNewVisit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              {isBranchPausedForNewBooking(nBranch) && (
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
                  ⏸️ Seattle/Kent tạm ngưng booking mới từ 16/12/2026 — chỉ xử lý hậu kỳ. Vui lòng chọn Garden Grove hoặc Fountain Valley.
                </div>
              )}
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Tên KOC *</label>
                  <input required className="input" value={nName} onChange={(e) => setNName(e.target.value)} placeholder="VD: Emily Tran" autoFocus />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Username IG</label>
                  <input className="input" value={nHandle} onChange={(e) => setNHandle(e.target.value)} placeholder="@emilyeats.oc" />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Tuần (KPI Week)</label>
                  <select className="select" value={nWeek} onChange={(e) => setNWeek(e.target.value)}>
                    {WEEK_OPTIONS.map((w) => (
                      <option key={w} value={w}>Tuần {w}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Tháng</label>
                  <select className="select" value={nMonth} onChange={(e) => setNMonth(e.target.value)}>
                    {monthOptions.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Chi nhánh</label>
                  <select
                    className="select"
                    value={nBranch}
                    onChange={(e) => {
                      const b = e.target.value as BranchName;
                      setNBranch(b);
                      setNOffer(getBranchOffer(b));
                    }}
                  >
                    <option value="Garden Grove">Garden Grove (OC Active)</option>
                    <option value="Fountain Valley">Fountain Valley (OC Active)</option>
                    <option value="MLK Seattle">MLK Seattle (Tạm ngưng mời mới)</option>
                    <option value="Kent">Kent (Tạm ngưng mời mới)</option>
                    <option value="Atlanta">Atlanta</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Offer</label>
                  <input className="input" value={nOffer} onChange={(e) => setNOffer(e.target.value)} />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Ngày ghé *</label>
                  <input
                    type="date"
                    required
                    className="input"
                    value={nDate}
                    onChange={(e) => {
                      setNDate(e.target.value);
                      const derived = deriveMonthFromIsoDate(e.target.value);
                      if (derived) setNMonth(derived);
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Giờ ghé</label>
                  <input className="input" value={nTime} onChange={(e) => setNTime(e.target.value)} />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Email</label>
                  <input className="input" value={nEmail} onChange={(e) => setNEmail(e.target.value)} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>Số điện thoại</label>
                  <input className="input" value={nPhone} onChange={(e) => setNPhone(e.target.value)} />
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={nRaw} onChange={(e) => setNRaw(e.target.checked)} />
                Thỏa thuận trả Raw Source (Cột R = TRUE)
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowAdd(false)}>Hủy</button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isBranchPausedForNewBooking(nBranch)}
                >
                  <CheckCircle2 size={14} /> Lưu lịch &amp; Tạo Link Portal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
