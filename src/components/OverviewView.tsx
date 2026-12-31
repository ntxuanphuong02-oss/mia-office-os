import React, { useMemo, useState } from 'react';
import {
  Plus,
  Layers,
  CheckCircle2,
  Clock,
  ArrowRight,
  Sparkles,
  FileSpreadsheet,
  Send,
  AlertTriangle,
  Film,
  Mail,
} from 'lucide-react';
import {
  ActiveYear,
  BookingStage,
  BookingStepId,
  KocRecord,
  MyTaskItem,
  NavSection,
} from '../types/booking';
import { STAGE_META } from '../data/seedData';
import { isOverduePost } from '../utils/scoring';
import { computeDailyAutomationRadar, isSheetAutoQualified } from '../utils/automation';
import { getKocStep } from './BookingFlowView';

interface OverviewViewProps {
  activeYear: ActiveYear;
  kocs: KocRecord[];
  tasks: MyTaskItem[];
  onToggleTask: (id: string) => void;
  onAddTask: (task: Omit<MyTaskItem, 'id' | 'done'>) => void;
  onOpen3D: () => void;
  onOpenFlowStep: (step: BookingStepId) => void;
  onNavigate: (nav: NavSection) => void;
}

const STEP_SUMMARY: { id: BookingStepId; num: string; title: string; sub: string }[] = [
  { id: 1, num: 'B1', title: 'Nhập Sheet & Mời DM', sub: 'KOC ≥75đ · ≥45s' },
  { id: 2, num: 'B2', title: 'Email & Báo Store', sub: 'Confirmed → Store' },
  { id: 3, num: 'B3', title: 'Hỏi thăm & Air bài', sub: 'Quá hạn · 4 Tags' },
  { id: 4, num: 'B4', title: 'Thu Raw Source', sub: 'Cột R = TRUE · Drive' },
  { id: 5, num: 'B5', title: 'Hoàn tất & Báo cáo', sub: 'Views · ER · Trello' },
];

export const OverviewView: React.FC<OverviewViewProps> = ({
  activeYear,
  kocs,
  tasks,
  onToggleTask,
  onAddTask,
  onOpen3D,
  onOpenFlowStep,
  onNavigate,
}) => {
  const [showNewTask, setShowNewTask] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPhase, setNewPhase] = useState<BookingStage>('outbound');
  const [newCycle, setNewCycle] = useState<MyTaskItem['cycle']>('Trong ca');
  const [newUrgent, setNewUrgent] = useState(false);

  const yearKocs = useMemo(
    () =>
      kocs.filter(
        (k) => k.year === activeYear && !k.isHistoricalArchive && k.approvalStep !== '5_rejected'
      ),
    [kocs, activeYear]
  );

  const stepCounts = useMemo(() => {
    const map: Record<BookingStepId, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const k of yearKocs) {
      if (!k.isBooked) {
        if (k.approvalStep === '4_approved' || isSheetAutoQualified(k) || Boolean(k.dateInvited)) {
          map[1] += 1;
        }
        continue;
      }
      map[getKocStep(k)] += 1;
    }
    return map;
  }, [yearKocs]);

  const radar = useMemo(() => computeDailyAutomationRadar(kocs, []), [kocs]);
  const bookedCount = yearKocs.filter((k) => k.isBooked).length;
  const airedCount = yearKocs.filter((k) => Boolean(k.postLink)).length;
  const overdueCount = yearKocs.filter((k) => isOverduePost(k)).length;
  const openTasks = tasks.filter((t) => !t.done);

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    onAddTask({
      title: newTitle.trim(),
      phase: newPhase,
      cycle: newCycle,
      dueLabel: 'Hôm nay',
      urgent: newUrgent,
      assignee: 'Thi',
    });
    setNewTitle('');
    setNewUrgent(false);
    setShowNewTask(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Serene Dark Olive Hero */}
      <div className="overview-hero" style={{ marginBottom: 0 }}>
        <div className="hero-top">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 23, fontWeight: 800, letterSpacing: '-0.02em' }}>
                Chào ca làm việc, Thi
              </h1>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.1)',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                Phòng 01 Booking · OC Active · Năm {activeYear}
              </span>
            </div>
            <p style={{ margin: '5px 0 0', fontSize: 12.5, color: '#aebdaf' }}>
              Kênh gửi cố định:{' '}
              <code style={{ color: '#c5e063' }}>@collab.invite.bymiaandmore</code> ·{' '}
              <code style={{ color: '#c5e063' }}>booking.miaandmore@gmail.com</code>
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              className="btn"
              style={{
                background: 'rgba(255,255,255,0.12)',
                borderColor: 'rgba(255,255,255,0.22)',
                color: '#ffffff',
              }}
              onClick={() => onNavigate('monthly_report')}
            >
              <FileSpreadsheet size={15} /> Báo cáo tháng (Sếp)
            </button>
            <button className="btn btn-lime" onClick={() => onOpenFlowStep(1)}>
              <Send size={15} /> Bắt đầu Bước 1 (Mời DM)
            </button>
            <button className="btn btn-primary" onClick={onOpen3D}>
              <Layers size={15} /> 3D AI Office
            </button>
          </div>
        </div>

        {/* 3 Clean Hero KPIs */}
        <div className="hero-kpi-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          <div className="hero-kpi-card" style={{ cursor: 'pointer' }} onClick={() => onOpenFlowStep(1)}>
            <div style={{ fontSize: 12, color: '#b4c2b5' }}>KOC OC ≥75đ sẵn sàng mời</div>
            <div className="hero-kpi-val tabular" style={{ color: '#c5e063' }}>
              {radar.readyForDmBatch.length}
            </div>
            <div style={{ fontSize: 12, color: '#b4c2b5' }}>
              Tự lọc từ Lead Sheet · Bấm để gửi DM ≥45s
            </div>
          </div>

          <div className="hero-kpi-card" style={{ cursor: 'pointer' }} onClick={() => onOpenFlowStep(2)}>
            <div style={{ fontSize: 12, color: '#b4c2b5' }}>KOC đã chốt lịch</div>
            <div className="hero-kpi-val tabular">{bookedCount}</div>
            <div style={{ fontSize: 12, color: '#86efac' }}>
              {airedCount} bài đã Air · {openTasks.length} đầu việc hôm nay
            </div>
          </div>

          <div className="hero-kpi-card" style={{ cursor: 'pointer' }} onClick={() => onOpenFlowStep(3)}>
            <div style={{ fontSize: 12, color: '#b4c2b5' }}>Quá hạn &gt;7 ngày chưa Air</div>
            <div
              className="hero-kpi-val tabular"
              style={{ color: overdueCount > 0 ? '#fca5a5' : '#86efac' }}
            >
              {overdueCount}
            </div>
            <div style={{ fontSize: 12, color: '#b4c2b5' }}>
              {overdueCount > 0 ? 'Bấm để mở Bước 3 nhắc ngay' : 'Mọi ca đều đúng tiến độ'}
            </div>
          </div>
        </div>

        {/* Interactive 5-Step Flow Strip */}
        <div className="hero-panel">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            <strong style={{ fontSize: 13 }}>
              Quy trình Booking 5 bước của Thi — bấm vào bước cần làm ngay
            </strong>
            <button
              className="btn btn-sm"
              style={{
                background: 'rgba(197,224,99,0.14)',
                borderColor: 'rgba(197,224,99,0.35)',
                color: '#c5e063',
              }}
              onClick={() => onOpenFlowStep(1)}
            >
              Vào làm việc <ArrowRight size={13} />
            </button>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(120px, 1fr))',
              gap: 8,
              overflowX: 'auto',
            }}
          >
            {STEP_SUMMARY.map((st) => (
              <button
                key={st.id}
                onClick={() => onOpenFlowStep(st.id)}
                style={{
                  textAlign: 'left',
                  padding: '10px 12px',
                  borderRadius: 11,
                  border: '1px solid rgba(255,255,255,0.11)',
                  background: 'rgba(255,255,255,0.05)',
                  color: '#f4f7f2',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: '#c5e063' }}>{st.num}</span>
                  <span
                    className="tabular"
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      padding: '1px 7px',
                      borderRadius: 999,
                      background: 'rgba(197,224,99,0.18)',
                      color: '#c5e063',
                    }}
                  >
                    {stepCounts[st.id]}
                  </span>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>{st.title}</div>
                <div style={{ fontSize: 11, color: '#a5b5a8', marginTop: 2 }}>{st.sub}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2 Balanced White Cards: Checklist + Quick Action Radar */}
      <div className="grid-2">
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Việc hôm nay của Thi</h2>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {openTasks.length} đang mở / {tasks.length} tổng
              </span>
            </div>
            <button className="btn btn-sm" onClick={() => setShowNewTask(true)}>
              <Plus size={13} /> Thêm việc
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tasks.map((t) => (
              <label
                key={t.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 11,
                  border: '1px solid var(--border)',
                  background: t.done ? 'var(--bg-subtle)' : 'var(--bg-surface)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => onToggleTask(t.id)}
                  style={{ marginTop: 3, accentColor: '#2e5a42', width: 15, height: 15 }}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      textDecoration: t.done ? 'line-through' : 'none',
                      color: t.done ? 'var(--text-muted)' : 'var(--text-primary)',
                    }}
                  >
                    {t.title}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <span className="badge badge-gray">{t.cycle}</span>
                    {t.urgent && !t.done && <span className="badge badge-red">Ưu tiên</span>}
                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)', marginLeft: 'auto' }}>
                      <Clock size={11} style={{ verticalAlign: -1, marginRight: 3 }} />
                      {t.dueLabel}
                    </span>
                  </div>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Right: Quick Action Shortcuts by Step (Replaces old BKS/Phương Approvals box) */}
        <div className="card">
          <div style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>Cần xử lý ngay hôm nay</h2>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Bấm vào từng mục để mở thẳng đúng bước làm việc
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
            <button
              className="card-subtle"
              style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontFamily: 'inherit' }}
              onClick={() => onOpenFlowStep(1)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Send size={16} color="var(--brand-forest)" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                    Bước 1 · Gửi DM mời KOC OC ≥75đ
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {radar.readyForDmBatch.length} sẵn sàng mời · {radar.dueForFollowUpReminder.length} đến hạn nhắc
                  </div>
                </div>
              </div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </button>

            <button
              className="card-subtle"
              style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontFamily: 'inherit' }}
              onClick={() => onOpenFlowStep(2)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Mail size={16} color="var(--brand-forest)" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                    Bước 2 · Confirm Email &amp; Báo Store
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {stepCounts[2]} KOC đang chờ hoàn tất Email / Báo Store
                  </div>
                </div>
              </div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </button>

            <button
              className="card-subtle"
              style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontFamily: 'inherit' }}
              onClick={() => onOpenFlowStep(3)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <AlertTriangle size={16} color={overdueCount > 0 ? '#dc2626' : 'var(--brand-forest)'} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                    Bước 3 · Nhắc quá hạn (&gt;7d), Hỏi thăm (+2d) &amp; Soi 4 Tags
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {overdueCount} quá hạn &gt;7d · {radar.due2DayFollowUp.length} mới ghé cần hỏi thăm
                  </div>
                </div>
              </div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </button>

            <button
              className="card-subtle"
              style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, fontFamily: 'inherit' }}
              onClick={() => onOpenFlowStep(4)}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Film size={16} color="var(--brand-forest)" />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: 'var(--text-primary)' }}>
                    Bước 4 · Thu Raw Source (Cột R = TRUE)
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {radar.rawEligiblePending.length} ca Cột R = TRUE đang chờ tải Raw lên Drive
                  </div>
                </div>
              </div>
              <ArrowRight size={15} color="var(--text-muted)" />
            </button>
          </div>
        </div>
      </div>

      {/* Add Task Modal */}
      {showNewTask && (
        <div className="modal-backdrop" onClick={() => setShowNewTask(false)}>
          <div className="modal-box" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <Sparkles size={17} color="var(--brand-forest)" />
              <h3 style={{ margin: 0, fontSize: 16 }}>Thêm việc mới cho Thi</h3>
            </div>
            <form onSubmit={handleCreateTask} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input
                className="input"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Nội dung đầu việc..."
                autoFocus
              />
              <div className="grid-2">
                <select
                  className="select"
                  value={newPhase}
                  onChange={(e) => setNewPhase(e.target.value as BookingStage)}
                >
                  {STAGE_META.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.step} — {s.label}
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  value={newCycle}
                  onChange={(e) => setNewCycle(e.target.value as MyTaskItem['cycle'])}
                >
                  <option value="Đầu ca">Đầu ca</option>
                  <option value="Trong ca">Trong ca</option>
                  <option value="Cuối ca">Cuối ca</option>
                </select>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={newUrgent}
                  onChange={(e) => setNewUrgent(e.target.checked)}
                />
                Đánh dấu ưu tiên
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowNewTask(false)}>
                  Hủy
                </button>
                <button type="submit" className="btn btn-primary">
                  <CheckCircle2 size={15} /> Lưu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
