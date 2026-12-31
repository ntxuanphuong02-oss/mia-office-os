import React, { useState } from 'react';
import { ExternalLink, FolderOpen, History, Users } from 'lucide-react';
import { AuditEntry, TeamMember } from '../types/booking';
import { MIA_LINKS } from '../data/seedData';

const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

export const TeamAndResourcesView: React.FC<{
  team: TeamMember[];
  logs: AuditEntry[];
  onCycleWorkMode: (memberId: string, dayIndex: number) => void;
}> = ({ team, logs, onCycleWorkMode }) => {
  const [tab, setTab] = useState<'team' | 'resources' | 'history'>('team');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="tab-pills" style={{ alignSelf: 'flex-start' }}>
        <button
          className={`tab-pill ${tab === 'team' ? 'active' : ''}`}
          onClick={() => setTab('team')}
        >
          <Users size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Nhân sự &amp; Lịch làm việc
        </button>
        <button
          className={`tab-pill ${tab === 'resources' ? 'active' : ''}`}
          onClick={() => setTab('resources')}
        >
          <FolderOpen size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Kho Google Sheet &amp; Drive
        </button>
        <button
          className={`tab-pill ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
        >
          <History size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
          Nhật ký thao tác ({logs.length})
        </button>
      </div>

      {tab === 'team' && (
        <div className="card">
          <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--text-muted)' }}>
            Bấm vào ô từng ngày để chuyển nhanh Onsite / Remote / Off.
          </p>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Nhân sự</th>
                  {DAYS.map((d) => (
                    <th key={d} style={{ textAlign: 'center' }}>
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {team.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          className="avatar-circle"
                          style={{ background: m.avatarColor, color: '#182219' }}
                        >
                          {m.initials}
                        </span>
                        <div>
                          <div style={{ fontWeight: 700 }}>
                            {m.name}{' '}
                            {m.isPrimaryBooking && (
                              <span className="badge badge-green" style={{ marginLeft: 4 }}>
                                Booking Lead
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{m.role}</div>
                        </div>
                      </div>
                    </td>
                    {m.workMode.map((wm, idx) => (
                      <td key={idx} style={{ textAlign: 'center' }}>
                        <button
                          onClick={() => onCycleWorkMode(m.id, idx)}
                          style={{
                            border: 'none',
                            borderRadius: 999,
                            padding: '4px 10px',
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            background:
                              wm === 'Onsite'
                                ? '#3c6850'
                                : wm === 'Remote'
                                  ? '#dce8e8'
                                  : 'var(--gray-bg)',
                            color:
                              wm === 'Onsite'
                                ? '#ffffff'
                                : wm === 'Remote'
                                  ? '#183a3a'
                                  : 'var(--gray-text)',
                          }}
                        >
                          {wm}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'resources' && (
        <div className="grid-2">
          {[
            {
              title: 'Sheet Danh sách mới (Lead Sheet)',
              desc: 'Tab KOL OC (Cột D: Ngày tìm, E: Ngày gửi) · KOL Seattle - Kent · TikTok Seattle',
              url: MIA_LINKS.leadSheet,
            },
            {
              title: 'Sheet Booking Tổng (Master Sheet)',
              desc: 'CONTACT LIST OC/SeattleKent & VISIT CALENDAR (Cột C, J, K, P, Q, R, S, T)',
              url: MIA_LINKS.masterSheet,
            },
            {
              title: 'Kho Drive Raw Source',
              desc: 'Chỉ dùng 3 folder chi nhánh: OC · Kent · MLK Seattle (YYYYMMDD - [user_ig] - [chi nhánh])',
              url: MIA_LINKS.rawDriveFolder,
            },
            {
              title: 'Kho Drive Video Air',
              desc: 'Lưu trữ bản Video đã đăng (Air) của các KOC Mía & More',
              url: MIA_LINKS.videoAirDriveFolder,
            },
            {
              title: 'Tài liệu Blueprint Vận hành Booking',
              desc: 'Quy trình 6 giai đoạn, bảng chấm điểm 100đ và Guardrails bất biến',
              url: MIA_LINKS.blueprintDoc,
            },
            {
              title: 'Tài liệu Quy trình & Kịch bản gốc',
              desc: 'Các mẫu DM, Email confirmation, mẫu Trello và prompt tìm KOC',
              url: MIA_LINKS.sopDoc,
            },
          ].map((res) => (
            <a
              key={res.title}
              href={res.url}
              target="_blank"
              rel="noreferrer"
              className="card"
              style={{
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{res.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {res.desc}
                </div>
              </div>
              <ExternalLink size={16} color="var(--brand-forest)" style={{ flexShrink: 0 }} />
            </a>
          ))}
        </div>
      )}

      {tab === 'history' && (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Người / Agent</th>
                  <th>Chi tiết hành động</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="tabular" style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                      {log.timestamp}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span
                        className={`badge ${
                          log.actorType === 'thi'
                            ? 'badge-green'
                            : log.actorType === 'phuong' || log.actorType === 'bks'
                              ? 'badge-amber'
                              : 'badge-blue'
                        }`}
                      >
                        {log.actor}
                      </span>
                    </td>
                    <td>{log.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
