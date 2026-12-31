import React, { useMemo, useRef, useState } from 'react';
import {
  Brain,
  Pause,
  Play,
  X,
  CheckCircle2,
  Plus,
  ExternalLink,
  Lock,
  Sparkles,
  CalendarClock,
  Shield,
} from 'lucide-react';
import {
  BrainRule,
  MyTaskItem,
  OfficeRoom,
  RoomSkill,
} from '../types/booking';

interface Office3DViewProps {
  rooms: OfficeRoom[];
  brainRules: BrainRule[];
  tasks: MyTaskItem[];
  pendingApprovalsCount: number;
  autoReplyEnabled: boolean;
  onToggleTool: (roomId: string, toolId: string) => void;
  onRunSkill: (room: OfficeRoom, skill: RoomSkill) => void;
  onAddBrainRule: (rule: Omit<BrainRule, 'id'>) => void;
  onToggleAutoReply: () => void;
  onOpenApprovals2D: () => void;
  onOpenPipeline2D: () => void;
}

const STARS = [
  { x: 65, y: 50, r: 1.4 },
  { x: 180, y: 38, r: 1.1 },
  { x: 310, y: 74, r: 1.6 },
  { x: 460, y: 32, r: 1.2 },
  { x: 680, y: 46, r: 1.5 },
  { x: 820, y: 68, r: 1.1 },
  { x: 935, y: 42, r: 1.7 },
  { x: 95, y: 710, r: 1.2 },
  { x: 890, y: 735, r: 1.4 },
  { x: 740, y: 755, r: 1.1 },
  { x: 245, y: 760, r: 1.5 },
];

const TREES = [
  { x: 165, y: 390, s: 1 },
  { x: 290, y: 165, s: 0.95 },
  { x: 690, y: 160, s: 1.05 },
  { x: 855, y: 395, s: 1 },
  { x: 345, y: 675, s: 0.9 },
  { x: 665, y: 675, s: 1 },
  { x: 120, y: 500, s: 0.85 },
  { x: 880, y: 510, s: 0.9 },
];

const PARASOLS = [
  { x: 350, y: 590, color: '#ef4444' },
  { x: 385, y: 615, color: '#1e293b' },
  { x: 655, y: 595, color: '#1e293b' },
];

export const Office3DView: React.FC<Office3DViewProps> = ({
  rooms,
  brainRules,
  tasks,
  pendingApprovalsCount,
  autoReplyEnabled,
  onToggleTool,
  onRunSkill,
  onAddBrainRule,
  onToggleAutoReply,
  onOpenApprovals2D,
  onOpenPipeline2D,
}) => {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>('room-booking');
  const [drawerTab, setDrawerTab] = useState<'overview' | 'tasks' | 'calendar' | 'settings'>(
    'overview'
  );
  const [showBrainModal, setShowBrainModal] = useState(false);
  const [pausedMotion, setPausedMotion] = useState(false);
  const [zoom, setZoom] = useState(0.84);
  const [pan, setPan] = useState({ x: 195, y: 0 });
  const dragRef = useRef<{ dragging: boolean; startX: number; startY: number; ox: number; oy: number }>({
    dragging: false,
    startX: 0,
    startY: 0,
    ox: 0,
    oy: 0,
  });

  // New Brain rule form
  const [newRuleTitle, setNewRuleTitle] = useState('');
  const [newRuleContent, setNewRuleContent] = useState('');
  const [newRuleCat, setNewRuleCat] = useState<BrainRule['category']>('Guardrail');

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const activeRoomsCount = rooms.filter((r) => r.status === 'active').length;

  const focusRoom = (room: OfficeRoom) => {
    setSelectedRoomId(room.id);
    setDrawerTab('overview');
    setZoom(1.18);
    // Offset slightly right so room stays clearly visible beside the left drawer
    setPan({
      x: (500 - room.position.x) * 0.65 + 150,
      y: (400 - room.position.y) * 0.55,
    });
  };

  const resetFit = () => {
    setZoom(selectedRoomId ? 0.84 : 1);
    setPan({ x: selectedRoomId ? 195 : 0, y: 0 });
  };

  const onMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, input, textarea, select, .campus-room-drawer, .campus-minimap')) {
      return;
    }
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      ox: pan.x,
      oy: pan.y,
    };
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!dragRef.current.dragging) return;
    setPan({
      x: dragRef.current.ox + (e.clientX - dragRef.current.startX),
      y: dragRef.current.oy + (e.clientY - dragRef.current.startY),
    });
  };

  const onMouseUp = () => {
    dragRef.current.dragging = false;
  };

  const onWheel = (e: React.WheelEvent) => {
    if ((e.target as HTMLElement).closest('.campus-room-drawer')) return;
    const delta = e.deltaY > 0 ? -0.1 : 0.1;
    setZoom((z) => Math.min(1.9, Math.max(0.65, Math.round((z + delta) * 100) / 100)));
  };

  const handleSaveBrainRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleTitle.trim() || !newRuleContent.trim()) return;
    onAddBrainRule({
      fileTag: `${String(brainRules.length + 1).padStart(2, '0')}-custom-rule.md`,
      category: newRuleCat,
      title: newRuleTitle.trim(),
      content: newRuleContent.trim(),
      strict: true,
    });
    setNewRuleTitle('');
    setNewRuleContent('');
  };

  return (
    <div
      className={`campus-root ${pausedMotion ? 'paused-motion' : ''}`}
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onWheel={onWheel}
    >
      {/* Top-Left Campus Pill */}
      <div className="campus-hud-top-left">
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: '50%',
            background: '#c5e063',
            boxShadow: '0 0 12px #c5e063',
          }}
        />
        <div>
          <div style={{ fontWeight: 800, fontSize: 13.5 }}>Mía &amp; More AI Campus</div>
          <div style={{ fontSize: 11.5, color: '#94a3b8' }}>
            {rooms.length} phòng ({activeRoomsCount} Active: <strong>Thi — Booking</strong>) /{' '}
            {brainRules.length} Brain rules
          </div>
        </div>
      </div>

      {/* Top-Right Controls */}
      <div className="campus-hud-top-right">
        <button className="campus-pill-btn" onClick={() => setShowBrainModal(true)}>
          <Brain size={14} color="#c5e063" />
          The BRAIN ({brainRules.length} rules)
        </button>
        <button className="campus-pill-btn" onClick={() => setPausedMotion((p) => !p)}>
          {pausedMotion ? <Play size={14} /> : <Pause size={14} />}
          {pausedMotion ? 'Resume motion' : 'Pause motion'}
        </button>
        <button className="campus-pill-btn highlight" onClick={onOpenApprovals2D}>
          Mở Approvals 2D
          <span
            style={{
              background: '#f5b942',
              color: '#1a1506',
              borderRadius: 999,
              padding: '1px 7px',
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            {pendingApprovalsCount}
          </span>
        </button>
      </div>

      {/* Interactive 2.5D Isometric SVG World */}
      <svg
        viewBox="0 0 1000 800"
        style={{
          width: '100%',
          height: '100%',
          cursor: dragRef.current.dragging ? 'grabbing' : 'grab',
        }}
      >
        <defs>
          <radialGradient id="brainGlow" cx="38%" cy="32%" r="65%">
            <stop offset="0%" stopColor="#ecfccb" />
            <stop offset="55%" stopColor="#c5e063" />
            <stop offset="100%" stopColor="#65a30d" />
          </radialGradient>
          <radialGradient id="islandGrad" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#3c7347" />
            <stop offset="75%" stopColor="#2e5938" />
            <stop offset="100%" stopColor="#214229" />
          </radialGradient>
          <filter id="softGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="8" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Stars */}
        {STARS.map((s, idx) => (
          <circle key={idx} cx={s.x} cy={s.y} r={s.r} fill="#e2e8f0" opacity="0.65" />
        ))}

        {/* Transformable Campus Layer */}
        <g
          transform={`translate(${500 + pan.x}, ${400 + pan.y}) scale(${zoom}) translate(-500, -400)`}
          style={{ transition: dragRef.current.dragging ? 'none' : 'transform 0.25s ease-out' }}
        >
          {/* Island Base Shadow & Rim */}
          <ellipse cx="500" cy="434" rx="442" ry="318" fill="#132919" opacity="0.95" />
          <ellipse cx="500" cy="414" rx="438" ry="308" fill="url(#islandGrad)" stroke="#4c8c58" strokeWidth="3" />

          {/* Radial Dark Pathways from Center to 6 Rooms */}
          {rooms.map((room) => (
            <g key={`path-${room.id}`}>
              <line
                x1="500"
                y1="408"
                x2={room.position.x}
                y2={room.position.y + 12}
                stroke="#1d2838"
                strokeWidth="22"
                strokeLinecap="round"
              />
              {/* Tiny glowing lamppost midpoint */}
              <g
                transform={`translate(${(500 + room.position.x) / 2}, ${
                  (408 + room.position.y) / 2 - 6
                })`}
              >
                <line x1="0" y1="0" x2="0" y2="-16" stroke="#111827" strokeWidth="2.5" />
                <circle cx="0" cy="-18" r="4" fill="#fef08a" filter="url(#softGlow)" />
              </g>
            </g>
          ))}

          {/* Trees */}
          {TREES.map((t, i) => (
            <g key={`tree-${i}`} transform={`translate(${t.x}, ${t.y}) scale(${t.s})`}>
              <ellipse cx="0" cy="14" rx="18" ry="8" fill="rgba(0,0,0,0.22)" />
              <rect x="-4" y="-2" width="8" height="16" rx="2" fill="#5c4033" />
              <circle cx="0" cy="-14" r="20" fill="#2d6a3e" />
              <circle cx="-5" cy="-19" r="13" fill="#3f8f54" opacity="0.7" />
            </g>
          ))}

          {/* Striped Parasols */}
          {PARASOLS.map((p, i) => (
            <g key={`para-${i}`} transform={`translate(${p.x}, ${p.y})`}>
              <ellipse cx="0" cy="11" rx="16" ry="7" fill="rgba(0,0,0,0.24)" />
              <line x1="0" y1="10" x2="0" y2="-6" stroke="#e2e8f0" strokeWidth="2" />
              <ellipse cx="0" cy="-6" rx="17" ry="10" fill="#f8fafc" />
              <path d="M-17,-6 Q0,-18 17,-6 L0,-6 Z" fill={p.color} />
            </g>
          ))}

          {/* Central Plaza & The BRAIN Sphere */}
          <g
            transform="translate(500, 408)"
            onClick={() => setShowBrainModal(true)}
            style={{ cursor: 'pointer' }}
          >
            <ellipse cx="0" cy="8" rx="84" ry="52" fill="#1e293b" opacity="0.85" />
            <ellipse cx="0" cy="2" rx="70" ry="42" fill="#e5e7eb" />
            <ellipse
              cx="0"
              cy="2"
              rx="48"
              ry="29"
              fill="none"
              stroke="#c5e063"
              strokeWidth="2.5"
              opacity="0.8"
            />
            {/* Glowing Sphere */}
            <circle
              cx="0"
              cy="-18"
              r="34"
              fill="url(#brainGlow)"
              filter="url(#softGlow)"
              className="brain-pulse"
            />
            {/* Floating Pill */}
            <g transform="translate(0, -76)">
              <rect
                x="-82"
                y="-22"
                width="164"
                height="40"
                rx="10"
                fill="#ecfccb"
                stroke="#84cc16"
                strokeWidth="1.5"
              />
              <text
                x="0"
                y="-5"
                textAnchor="middle"
                fill="#142914"
                fontSize="12.5"
                fontWeight="800"
              >
                The BRAIN
              </text>
              <text x="0" y="10" textAnchor="middle" fill="#365314" fontSize="10.5" fontWeight="600">
                {brainRules.length} rules / shared memory
              </text>
            </g>
          </g>

          {/* 6 Isometric Open-Walled Rooms */}
          {rooms.map((room) => {
            const isSelected = room.id === selectedRoomId;
            const isActive = room.status === 'active';
            return (
              <g
                key={room.id}
                transform={`translate(${room.position.x}, ${room.position.y})`}
                onClick={() => focusRoom(room)}
                style={{ cursor: 'pointer' }}
              >
                {/* Drop shadow */}
                <polygon
                  points="0,-46 92,4 0,56 -92,4"
                  transform="translate(0, 14)"
                  fill="rgba(0,0,0,0.34)"
                />
                {/* Isometric Floor Slab */}
                <polygon
                  points="0,-48 92,2 0,52 -92,2"
                  fill={room.floorColor}
                  stroke={isSelected ? '#c5e063' : isActive ? '#84cc16' : 'rgba(255,255,255,0.2)'}
                  strokeWidth={isSelected ? 3.5 : isActive ? 2.5 : 1.5}
                />
                {/* Left Back Wall */}
                <polygon
                  points="-92,2 0,-48 0,-86 -92,-36"
                  fill={room.wallColor}
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1"
                />
                {/* Right Back Wall */}
                <polygon
                  points="0,-48 92,2 92,-36 0,-86"
                  fill={room.wallColor}
                  opacity="0.85"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1"
                />
                {/* Striped Awning Left */}
                <polygon points="-95,-35 0,-86 6,-82 -89,-31" fill={room.accentColor} />
                {/* Window Grid on Right Wall */}
                <g transform="translate(36, -42) skewY(27)">
                  <rect x="0" y="0" width="32" height="22" rx="2" fill="#0f172a" />
                  <rect x="3" y="3" width="7" height="7" fill="#fde047" />
                  <rect x="13" y="3" width="7" height="7" fill="#f472b6" />
                  <rect x="23" y="3" width="6" height="7" fill="#38bdf8" />
                  <rect x="3" y="12" width="7" height="7" fill="#34d399" />
                  <rect x="13" y="12" width="7" height="7" fill="#c5e063" />
                  <rect x="23" y="12" width="6" height="7" fill="#fb923c" />
                </g>

                {/* White Desk + Monitor */}
                <polygon points="-44,-6 -12,-23 8,-12 -24,5" fill="#f1f5f9" />
                <polygon points="-32,-14 -20,-21 -20,-32 -32,-25" fill="#1e293b" />

                {/* Round Meeting Table + Potted Plant */}
                <ellipse cx="22" cy="8" rx="18" ry="11" fill="#e2e8f0" />
                <circle cx="48" cy="18" r="8" fill="#4ade80" />

                {/* Pawn Characters inside Room */}
                {room.agents.slice(0, 4).map((ag, idx) => {
                  const offsets = [
                    { dx: -16, dy: -8 },
                    { dx: 12, dy: -16 },
                    { dx: 30, dy: -4 },
                    { dx: -2, dy: 14 },
                  ];
                  const pos = offsets[idx % offsets.length];
                  return (
                    <g
                      key={ag.id}
                      transform={`translate(${pos.dx}, ${pos.dy})`}
                      className={ag.status === 'Active' ? 'pawn-bob' : ''}
                    >
                      <ellipse cx="0" cy="10" rx="7" ry="4" fill="rgba(0,0,0,0.3)" />
                      <path
                        d="M-6,8 C-6,-4 6,-4 6,8 Z"
                        fill={ag.avatarColor}
                        stroke="#0f172a"
                        strokeWidth="0.8"
                      />
                      <circle cx="0" cy="-6" r="5.5" fill={ag.isHuman ? '#fde68a' : '#e2e8f0'} />
                    </g>
                  );
                })}

                {/* Floating Room Label Card */}
                <g transform="translate(0, -104)">
                  <rect
                    x="-76"
                    y="-22"
                    width="152"
                    height="38"
                    rx="10"
                    fill="rgba(15, 22, 36, 0.92)"
                    stroke={isActive ? '#c5e063' : 'rgba(255,255,255,0.18)'}
                    strokeWidth={isActive ? 1.8 : 1}
                  />
                  <circle cx="-62" cy="-8" r="4.5" fill={room.accentColor} />
                  <text
                    x="-52"
                    y="-4"
                    fill="#ffffff"
                    fontSize="11.5"
                    fontWeight="800"
                  >
                    {room.code} {room.shortName}
                  </text>
                  <text x="-64" y="10" fill={isActive ? '#c5e063' : '#94a3b8'} fontSize="9.8" fontWeight="600">
                    {isActive
                      ? `LIVE • Thi + ${room.agents.length - 1} trợ lý`
                      : `Khung sẵn • Mở rộng sau`}
                  </text>
                </g>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Left Glassmorphic Room Detail Drawer (Pyzy Studio style) */}
      {selectedRoom && (
        <div className="campus-room-drawer">
          {/* Striped Top Bar */}
          <div
            style={{
              height: 7,
              background: `repeating-linear-gradient(135deg, ${selectedRoom.accentColor}, ${selectedRoom.accentColor} 10px, #111827 10px, #111827 20px)`,
            }}
          />

          <div style={{ padding: '14px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', color: '#94a3b8' }}>
                {selectedRoom.code} / {selectedRoom.name.toUpperCase()}
              </span>
              <button
                className="icon-btn-dark"
                onClick={() => setSelectedRoomId(null)}
                title="Đóng bảng chi tiết phòng"
              >
                <X size={14} />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 11, marginTop: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: selectedRoom.accentColor,
                  color: '#111827',
                  fontWeight: 800,
                  fontSize: 15,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {selectedRoom.code}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#fff' }}>
                  {selectedRoom.name}
                </div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  Lead: <strong style={{ color: '#c5e063' }}>{selectedRoom.leadName}</strong> •{' '}
                  {selectedRoom.leadRole}
                </div>
              </div>
            </div>

            {/* 4 Drawer Tabs */}
            <div style={{ display: 'flex', gap: 14, marginTop: 14 }}>
              {(['overview', 'tasks', 'calendar', 'settings'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setDrawerTab(t)}
                  style={{
                    background: 'none',
                    border: 'none',
                    borderBottom:
                      drawerTab === t ? '2px solid #c5e063' : '2px solid transparent',
                    padding: '4px 2px 7px',
                    color: drawerTab === t ? '#ffffff' : '#94a3b8',
                    fontFamily: 'inherit',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                  }}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Drawer Body */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '14px 16px 18px' }}>
            {drawerTab === 'overview' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ margin: 0, fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.55 }}>
                  {selectedRoom.description}
                </p>

                {/* KPIs */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {selectedRoom.kpis.map((k, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.09)',
                        borderRadius: 11,
                        padding: '9px 10px',
                      }}
                    >
                      <div style={{ fontSize: 10.5, color: '#94a3b8' }}>{k.label}</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: '#fff', marginTop: 3 }} className="tabular">
                        {k.value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Connected Tools */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      fontWeight: 700,
                      marginBottom: 8,
                    }}
                  >
                    <span>Connected tools</span>
                    <span style={{ color: '#94a3b8', fontWeight: 500 }}>
                      {selectedRoom.tools.filter((t) => t.connected).length} live (bấm để bật/tắt)
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    {selectedRoom.tools.map((tool) => (
                      <div
                        key={tool.id}
                        onClick={() => onToggleTool(selectedRoom.id, tool.id)}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 10,
                          minWidth: 0,
                          overflow: 'hidden',
                          border: `1px solid ${
                            tool.connected
                              ? 'rgba(197,224,99,0.4)'
                              : 'rgba(255,255,255,0.1)'
                          }`,
                          background: tool.connected
                            ? 'rgba(46,90,66,0.28)'
                            : 'rgba(255,255,255,0.03)',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <span
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 6,
                              background: 'rgba(255,255,255,0.1)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 10.5,
                              fontWeight: 800,
                              flexShrink: 0,
                            }}
                          >
                            {tool.code}
                          </span>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: 11.5,
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {tool.name}
                            </div>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: tool.connected ? '#86efac' : '#94a3b8',
                              }}
                            >
                              {tool.connected ? 'Connected' : 'Off'}
                            </div>
                          </div>
                          {tool.url && (
                            <a
                              href={tool.url}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{ color: '#c5e063' }}
                              title="Mở tài nguyên thật"
                            >
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Skills */}
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12,
                      fontWeight: 700,
                      marginBottom: 8,
                    }}
                  >
                    <span>Skills quy trình</span>
                    <span style={{ color: '#c5e063', fontSize: 11 }}>
                      The BRAIN → Đẩy về 2D Approvals
                    </span>
                  </div>
                  {selectedRoom.skills.length === 0 ? (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: 'rgba(255,255,255,0.04)',
                        fontSize: 12,
                        color: '#94a3b8',
                      }}
                    >
                      Phòng đang dựng sẵn khung mở rộng — chưa gán nhân sự AI/skills riêng.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedRoom.skills.map((sk) => (
                        <div
                          key={sk.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 11,
                            background: 'rgba(255,255,255,0.04)',
                            border: '1px solid rgba(255,255,255,0.09)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>
                              <code>{sk.command}</code>
                            </div>
                            <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                              {sk.description}
                            </div>
                          </div>
                          {sk.paused ? (
                            <span
                              title={sk.pausedReason}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '5px 9px',
                                borderRadius: 8,
                                background: 'rgba(245,158,11,0.18)',
                                color: '#fcd37b',
                                fontSize: 11,
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <Lock size={11} /> Tạm ngưng
                            </span>
                          ) : (
                            <button
                              onClick={() => onRunSkill(selectedRoom, sk)}
                              style={{
                                padding: '6px 12px',
                                borderRadius: 8,
                                border: '1px solid #c5e063',
                                background: 'rgba(197,224,99,0.14)',
                                color: '#c5e063',
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: 'pointer',
                                flexShrink: 0,
                              }}
                            >
                              Run
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Agents & Staff */}
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                    Nhân sự &amp; Trợ lý ({selectedRoom.agents.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {selectedRoom.agents.map((ag) => (
                      <div
                        key={ag.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: 'rgba(255,255,255,0.04)',
                        }}
                      >
                        <span
                          className="avatar-circle"
                          style={{ background: ag.avatarColor, color: '#111827', width: 32, height: 32 }}
                        >
                          {ag.initials}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>
                            {ag.name}{' '}
                            {ag.isLead && (
                              <span
                                style={{
                                  fontSize: 10,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  background: '#c5e063',
                                  color: '#142214',
                                  marginLeft: 4,
                                }}
                              >
                                LEAD
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>{ag.role}</div>
                        </div>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: ag.status === 'Active' ? '#86efac' : '#94a3b8',
                          }}
                        >
                          {ag.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {selectedRoom.id === 'room-booking' && (
                  <button
                    className="btn btn-lime"
                    style={{ width: '100%' }}
                    onClick={onOpenPipeline2D}
                  >
                    <Sparkles size={15} /> Mở bàn Booking 6 giai đoạn của Thi (2D)
                  </button>
                )}
              </div>
            )}

            {drawerTab === 'tasks' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>
                  Đầu việc đang giao cho <strong>{selectedRoom.leadName}</strong>:
                </div>
                {selectedRoom.id === 'room-booking' ? (
                  tasks.map((t) => (
                    <div
                      key={t.id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: 11,
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.09)',
                      }}
                    >
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: t.done ? '#86efac' : '#fff' }}>
                        {t.done ? '✓ ' : ''}
                        {t.title}
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4 }}>
                        {t.cycle} • {t.dueLabel}
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ fontSize: 12.5, color: '#94a3b8' }}>
                    Phòng chưa có đầu việc riêng. Khi thêm nhân sự cho phòng này, đầu việc sẽ hiển
                    thị tại đây.
                  </div>
                )}
              </div>
            )}

            {drawerTab === 'calendar' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {selectedRoom.schedules.map((sc) => (
                  <div
                    key={sc.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 11,
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(255,255,255,0.09)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#c5e063', fontSize: 11.5, fontWeight: 700 }}>
                      <CalendarClock size={13} /> {sc.time}
                    </div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, marginTop: 4 }}>{sc.label}</div>
                    <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                      Skill: <code>{sc.skill}</code>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {drawerTab === 'settings' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {selectedRoom.id === 'room-booking' && (
                  <div
                    style={{
                      padding: '11px 12px',
                      borderRadius: 11,
                      background: 'rgba(46,90,66,0.28)',
                      border: '1px solid rgba(197,224,99,0.35)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <strong style={{ fontSize: 12.5 }}>Chế độ Auto-Reply trong ca (Thi)</strong>
                      <button
                        onClick={onToggleAutoReply}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 999,
                          border: 'none',
                          background: autoReplyEnabled ? '#c5e063' : '#475569',
                          color: autoReplyEnabled ? '#142214' : '#fff',
                          fontWeight: 800,
                          fontSize: 11,
                          cursor: 'pointer',
                        }}
                      >
                        {autoReplyEnabled ? 'ĐANG BẬT' : 'ĐANG TẮT'}
                      </button>
                    </div>
                    <p style={{ margin: '6px 0 0', fontSize: 11.5, color: '#cbd5e1' }}>
                      Được tự trả lời KOC đang trao đổi (hỏi chi nhánh/ngày giờ/Email/SĐT, dời lịch
                      thường, từ chối khéo paid, cảm ơn) — vẫn giữ giãn cách ≥45s &amp; ghi log.
                    </p>
                  </div>
                )}

                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                    <Shield size={13} style={{ verticalAlign: -2, marginRight: 5 }} />
                    Phân quyền tài nguyên &amp; Guardrails
                  </div>
                  {selectedRoom.permissions.map((perm, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 9,
                        background: 'rgba(255,255,255,0.04)',
                        marginBottom: 6,
                        fontSize: 12,
                      }}
                    >
                      <span>{perm.doc}</span>
                      <span style={{ color: '#c5e063', fontWeight: 600, textAlign: 'right' }}>
                        {perm.mode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom-Right Minimap (Pyzy Studio style) */}
      <div className="campus-minimap">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 11,
            fontWeight: 700,
            marginBottom: 6,
          }}
        >
          <span>MAP</span>
          <span className="tabular">{Math.round(zoom * 100)}%</span>
        </div>
        <svg viewBox="0 0 200 110" style={{ width: '100%', height: 92 }}>
          <ellipse cx="100" cy="55" rx="88" ry="48" fill="#2e5938" stroke="#5ea86d" strokeWidth="1.5" />
          <circle
            cx="100"
            cy="55"
            r="11"
            fill="#c5e063"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowBrainModal(true)}
          />
          {rooms.map((room) => {
            const mx = (room.position.x / 1000) * 180 + 10;
            const my = (room.position.y / 800) * 94 + 8;
            const isSel = room.id === selectedRoomId;
            return (
              <rect
                key={`mm-${room.id}`}
                x={mx - 7}
                y={my - 7}
                width="14"
                height="14"
                rx="3"
                transform={`rotate(45 ${mx} ${my})`}
                fill={room.accentColor}
                stroke={isSel ? '#ffffff' : '#0f172a'}
                strokeWidth={isSel ? 2.2 : 1}
                style={{ cursor: 'pointer' }}
                onClick={() => focusRoom(room)}
              />
            );
          })}
        </svg>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1.4fr', gap: 5, marginTop: 6 }}>
          <button
            className="campus-pill-btn"
            style={{ justifyContent: 'center', padding: '5px 0' }}
            onClick={() => setZoom((z) => Math.max(0.65, Math.round((z - 0.15) * 100) / 100))}
          >
            −
          </button>
          <button
            className="campus-pill-btn"
            style={{ justifyContent: 'center', padding: '5px 0' }}
            onClick={() => setZoom((z) => Math.min(1.9, Math.round((z + 0.15) * 100) / 100))}
          >
            +
          </button>
          <button
            className="campus-pill-btn"
            style={{
              justifyContent: 'center',
              padding: '5px 0',
              borderColor: '#c5e063',
              color: '#c5e063',
            }}
            onClick={resetFit}
          >
            FIT
          </button>
        </div>
      </div>

      {/* The BRAIN Shared Memory Modal */}
      {showBrainModal && (
        <div className="modal-backdrop" onClick={() => setShowBrainModal(false)}>
          <div className="modal-box" style={{ maxWidth: 760 }} onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Brain size={22} color="var(--brand-forest)" />
                <div>
                  <h2 style={{ margin: 0, fontSize: 17 }}>
                    The BRAIN — Bộ nhớ quy trình &amp; Guardrails bất biến (Mía &amp; More)
                  </h2>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Mọi kỹ năng của Thi (Phòng 01 Booking) và các phòng khác đều đọc luật từ đây.
                  </div>
                </div>
              </div>
              <button className="btn btn-sm" onClick={() => setShowBrainModal(false)}>
                <X size={15} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, marginBottom: 16 }}>
              {brainRules.map((rule, idx) => (
                <div key={rule.id} className="card-subtle">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                    <span className="badge badge-gray">#{idx + 1}</span>
                    <code style={{ fontSize: 11.5, color: 'var(--brand-forest)', fontWeight: 700 }}>
                      {rule.fileTag}
                    </code>
                    <span className="badge badge-blue">{rule.category}</span>
                    {rule.strict && <span className="badge badge-red">Bất biến</span>}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 2 }}>{rule.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{rule.content}</div>
                </div>
              ))}
            </div>

            <form onSubmit={handleSaveBrainRule} className="card-subtle">
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
                <Plus size={14} style={{ verticalAlign: -2, marginRight: 4 }} />
                Thêm ghi chú / luật vận hành mới vào The BRAIN
              </div>
              <div className="grid-2" style={{ gap: 8, marginBottom: 8 }}>
                <input
                  className="input"
                  value={newRuleTitle}
                  onChange={(e) => setNewRuleTitle(e.target.value)}
                  placeholder="Tiêu đề quy tắc mới..."
                />
                <select
                  className="select"
                  value={newRuleCat}
                  onChange={(e) => setNewRuleCat(e.target.value as BrainRule['category'])}
                >
                  <option value="Guardrail">Guardrail</option>
                  <option value="Campaign">Campaign</option>
                  <option value="Scoring">Scoring</option>
                  <option value="Approval">Approval</option>
                  <option value="Raw Source">Raw Source</option>
                  <option value="Report">Report</option>
                </select>
              </div>
              <textarea
                className="textarea"
                style={{ minHeight: 72 }}
                value={newRuleContent}
                onChange={(e) => setNewRuleContent(e.target.value)}
                placeholder="Nội dung chi tiết quy tắc áp dụng cho Thi & team..."
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                <button type="submit" className="btn btn-primary btn-sm">
                  <CheckCircle2 size={14} /> Thêm note vào The BRAIN
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
