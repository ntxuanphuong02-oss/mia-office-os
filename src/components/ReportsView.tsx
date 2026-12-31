import React, { useMemo, useState } from 'react';
import { Copy, BarChart3, Calendar, FileText, TrendingUp } from 'lucide-react';
import { ActiveYear, BranchName, KocRecord } from '../types/booking';
import { buildDailyTrelloReport, computeER } from '../utils/scoring';

interface ReportsViewProps {
  kocs: KocRecord[];
  activeYear: ActiveYear;
  onNotify: (msg: string) => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ kocs, activeYear, onNotify }) => {
  const [tab, setTab] = useState<'week_month' | 'daily' | 'er_ranking'>('week_month');
  const [granularity, setGranularity] = useState<'week' | 'month'>('week');
  const [branchFilter, setBranchFilter] = useState<'ALL' | BranchName>('ALL');
  const [reportDate, setReportDate] = useState('30/12');

  const dailyText = useMemo(() => buildDailyTrelloReport(kocs, reportDate), [kocs, reportDate]);

  const booked = useMemo(
    () =>
      kocs
        .filter((k) => k.isBooked && k.year === activeYear)
        .filter((k) => branchFilter === 'ALL' || k.branch === branchFilter),
    [kocs, activeYear, branchFilter]
  );

  // Build 10-column Team Portal summary rows grouped by Week or Month
  const summaryRows = useMemo(() => {
    const map = new Map<string, KocRecord[]>();
    for (const k of booked) {
      const key =
        granularity === 'week'
          ? k.kpiWeek || 'W4-Dec (T12/2026)'
          : k.kpiMonth || `T12/${activeYear}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(k);
    }
    return Array.from(map.entries()).map(([period, list]) => {
      const visited = list.filter((k) => k.visitOutcome === 'Đã đến').length;
      const aired = list.filter((k) => Boolean(k.postLink)).length;
      const airPct = list.length > 0 ? Math.round((aired / list.length) * 100) : 0;
      const rawAgreed = list.filter((k) => k.agreedRawSource).length;
      const rawReturned = list.filter((k) => k.agreedRawSource && k.returnedRawSource).length;
      const videoSaved = list.filter((k) => k.videoAirSaved).length;
      const views = list.reduce((s, k) => s + (typeof k.views === 'number' ? k.views : 0), 0);
      const likes = list.reduce(
        (s, k) => s + (typeof k.likes === 'number' && Number.isFinite(k.likes) ? k.likes : 0),
        0
      );
      const hiddenLikesCount = list.filter((k) => k.likes === 'x').length;
      const comments = list.reduce(
        (s, k) => s + (typeof k.comments === 'number' ? k.comments : 0),
        0
      );
      const kocReplies = list.reduce((s, k) => s + (k.kocReplyUniqueCount || 0), 0);
      return {
        period,
        bookedCount: list.length,
        visited,
        aired,
        airPct,
        rawReturned,
        rawAgreed,
        videoSaved,
        views,
        likes,
        hiddenLikesCount,
        comments,
        kocReplies,
      };
    });
  }, [booked, granularity, activeYear]);

  const liveKocs = booked.filter((k) => Boolean(k.postLink));

  const buildCopyableSummary = () => {
    const header = `📊 BÁO CÁO BOOKING KOC MÍA & MORE (${
      granularity === 'week' ? 'THEO TUẦN' : 'THEO THÁNG'
    } · ${activeYear}${branchFilter !== 'ALL' ? ` · ${branchFilter}` : ''})\n`;
    const body = summaryRows
      .map(
        (r) =>
          `• ${r.period}: Chốt ${r.bookedCount} | Đến ${r.visited} | Air ${r.aired} (${r.airPct}%) | Thu Raw ${r.rawReturned}/${r.rawAgreed} | Lưu Air ${r.videoSaved} | Views ${r.views.toLocaleString()} | Likes ${r.likes.toLocaleString()} | Cmt ${r.comments.toLocaleString()} | KOC Reply ${r.kocReplies}`
      )
      .join('\n');
    return header + body;
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    onNotify(`Đã sao chép ${label}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div className="tab-pills">
          <button
            className={`tab-pill ${tab === 'week_month' ? 'active' : ''}`}
            onClick={() => setTab('week_month')}
          >
            <Calendar size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            1. Báo cáo Tuần / Tháng (10 cột)
          </button>
          <button
            className={`tab-pill ${tab === 'daily' ? 'active' : ''}`}
            onClick={() => setTab('daily')}
          >
            <FileText size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            2. Báo cáo Ngày (Trello 5 mục)
          </button>
          <button
            className={`tab-pill ${tab === 'er_ranking' ? 'active' : ''}`}
            onClick={() => setTab('er_ranking')}
          >
            <BarChart3 size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
            3. Phân nhóm ER% từng KOC
          </button>
        </div>

        <span className="badge badge-green">
          <TrendingUp size={12} /> ER (%) = (Like + Comment) / Views · KOC Reply (1 tk = 1 lượt)
        </span>
      </div>

      {/* Tab 1: 10-Column Executive Weekly/Monthly Report matching Team Portal */}
      {tab === 'week_month' && (
        <div className="card">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginBottom: 14,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                📈 Bảng Báo cáo {granularity === 'week' ? 'theo Tuần' : 'theo Tháng'} ({activeYear})
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Tổng hợp KPI Booking KOC Mía &amp; More — Copy nhanh 1 chạm cho Ban điều hành &amp; Editor
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="select"
                style={{ width: 165 }}
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value as 'ALL' | BranchName)}
              >
                <option value="ALL">Tất cả chi nhánh</option>
                <option value="Garden Grove">Garden Grove</option>
                <option value="Fountain Valley">Fountain Valley</option>
                <option value="MLK Seattle">Seattle MLK</option>
                <option value="Kent">Kent</option>
                <option value="Atlanta">Atlanta</option>
              </select>
              <div className="tab-pills">
                <button
                  className={`tab-pill ${granularity === 'week' ? 'active' : ''}`}
                  onClick={() => setGranularity('week')}
                >
                  📆 Báo cáo Tuần
                </button>
                <button
                  className={`tab-pill ${granularity === 'month' ? 'active' : ''}`}
                  onClick={() => setGranularity('month')}
                >
                  🗓️ Báo cáo Tháng
                </button>
              </div>
              <button
                className="btn btn-lime btn-sm"
                onClick={() => copyText(buildCopyableSummary(), 'Báo cáo Tuần/Tháng 10 cột')}
              >
                <Copy size={13} /> 📋 Copy Báo cáo
              </button>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{granularity === 'week' ? 'Tuần' : 'Tháng'}</th>
                  <th>Đã chốt</th>
                  <th>Đã đến</th>
                  <th>Đã Air (%)</th>
                  <th>Thu Raw</th>
                  <th>Lưu Air</th>
                  <th>Tổng Views</th>
                  <th>Tổng Likes</th>
                  <th>Tổng Cmt</th>
                  <th>KOC Reply (1 tk/lượt)</th>
                </tr>
              </thead>
              <tbody>
                {summaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                      Chưa có dữ liệu KOC chốt lịch cho năm {activeYear}.
                    </td>
                  </tr>
                ) : (
                  summaryRows.map((r) => (
                    <tr key={r.period}>
                      <td style={{ fontWeight: 700 }}>{r.period}</td>
                      <td className="tabular">{r.bookedCount}</td>
                      <td className="tabular">{r.visited}</td>
                      <td className="tabular">
                        <strong>{r.aired}</strong> ({r.airPct}%)
                      </td>
                      <td className="tabular">
                        {r.rawReturned} / {r.rawAgreed}
                      </td>
                      <td className="tabular">{r.videoSaved}</td>
                      <td className="tabular">
                        {r.views > 0 ? r.views.toLocaleString() : '—'}
                      </td>
                      <td className="tabular">
                        {r.likes > 0 ? r.likes.toLocaleString() : '—'}
                        {r.hiddenLikesCount > 0 && (
                          <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 5 }}>
                            ({r.hiddenLikesCount} ẩn &apos;x&apos;)
                          </span>
                        )}
                      </td>
                      <td className="tabular">
                        {r.comments > 0 ? r.comments.toLocaleString() : '—'}
                      </td>
                      <td className="tabular">
                        <strong>{r.kocReplies > 0 ? r.kocReplies : '—'}</strong>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Daily Trello Report */}
      {tab === 'daily' && (
        <div className="card">
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 16 }}>
                Mẫu Báo cáo Ngày trên Trello (5 mục chuẩn — Tự tổng hợp từ ca của Thi)
              </h2>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Dùng tên KOC tự nhiên (tuyệt đối không ghi mã O-xxx / S-xxx), không bịa số liệu.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                style={{ width: 96 }}
                value={reportDate}
                onChange={(e) => setReportDate(e.target.value)}
              />
              <button
                className="btn btn-primary"
                onClick={() => copyText(dailyText, 'Báo cáo Ngày (Trello)')}
              >
                <Copy size={14} /> Copy dán lên Trello
              </button>
            </div>
          </div>

          <div className="code-block" style={{ lineHeight: 1.7 }}>
            {dailyText}
          </div>
        </div>
      )}

      {/* Tab 3: ER% Classification */}
      {tab === 'er_ranking' && (
        <div className="card">
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>
            Phân nhóm hiệu quả ER% từng KOC (Top reach • Top cân đối • Top tương tác • Hiệu quả kém • Thiếu data)
          </h3>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>KOC</th>
                  <th>Chi nhánh</th>
                  <th>Views</th>
                  <th>Likes + Cmt</th>
                  <th>KOC Reply (1 tk/lượt)</th>
                  <th>ER (%)</th>
                  <th>Phân nhóm</th>
                  <th>Code 15%</th>
                </tr>
              </thead>
              <tbody>
                {liveKocs.map((k) => {
                  const er = computeER(k);
                  const grpClass =
                    er.group === 'Top cân đối' || er.group === 'Top tương tác'
                      ? 'badge-green'
                      : er.group === 'Top reach'
                        ? 'badge-blue'
                        : er.group === 'Thiếu data'
                          ? 'badge-gray'
                          : 'badge-red';
                  return (
                    <tr key={k.id}>
                      <td>
                        <strong>{k.name}</strong>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{k.handle}</div>
                      </td>
                      <td>{k.branch}</td>
                      <td className="tabular">{k.views?.toLocaleString() ?? 'Thiếu data'}</td>
                      <td className="tabular">
                        {typeof k.likes === 'number' && typeof k.comments === 'number'
                          ? (k.likes + k.comments).toLocaleString()
                          : k.likes === 'x'
                            ? 'x (Ẩn like)'
                            : 'Thiếu data'}
                      </td>
                      <td className="tabular">{k.kocReplyUniqueCount ?? 'Thiếu data'}</td>
                      <td className="tabular">
                        <strong>{er.erPct !== null ? `${er.erPct}%` : 'Thiếu data'}</strong>
                      </td>
                      <td>
                        <span className={`badge ${grpClass}`}>{er.group}</span>
                      </td>
                      <td>{k.discountCode || '— (OC)'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
