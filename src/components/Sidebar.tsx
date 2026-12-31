import React from 'react';
import {
  LayoutGrid,
  Layers,
  Home,
  GitBranch,
  CalendarDays,
  BarChart3,
  FileSpreadsheet,
  Users,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Settings,
} from 'lucide-react';
import { NavSection, ThemeMode, WorkspaceMode } from '../types/booking';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  theme: ThemeMode;
  onChangeTheme: (theme: ThemeMode) => void;
  overdueCount: number;
  onOpenBackup: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  collapsed,
  onToggleCollapse,
  mode,
  onChangeMode,
  activeNav,
  onSelectNav,
  theme,
  onChangeTheme,
  overdueCount,
  onOpenBackup,
}) => {
  const navItems: {
    id: NavSection;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    badgeDanger?: boolean;
  }[] = [
    { id: 'monthly_report', label: 'Báo cáo tháng (Sếp)', icon: <FileSpreadsheet size={16} /> },
    { id: 'overview', label: 'Tổng quan hôm nay', icon: <Home size={16} /> },
    {
      id: 'flow',
      label: 'Làm việc Booking (5 bước)',
      icon: <GitBranch size={16} />,
      badge: overdueCount,
      badgeDanger: overdueCount > 0,
    },
    { id: 'calendar', label: 'Lịch ghé quán (W1–W5)', icon: <CalendarDays size={16} /> },
    { id: 'reports', label: 'Báo cáo Ngày / Tuần', icon: <BarChart3 size={16} /> },
    { id: 'team', label: 'Kho Sheet / Drive & Nhật ký', icon: <Users size={16} /> },
  ];

  const handleNavClick = (id: NavSection) => {
    onSelectNav(id);
    if (mode === '3d') onChangeMode('2d');
  };

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        <div className="brand-mark">
          <div className="brand-logo">M</div>
          {!collapsed && (
            <div style={{ minWidth: 0 }}>
              <div className="brand-title">mía &amp; more</div>
              <div className="brand-sub">Marketing Office OS</div>
            </div>
          )}
        </div>
        <button
          className="icon-btn-dark"
          onClick={onToggleCollapse}
          title={collapsed ? 'Mở rộng' : 'Thu gọn'}
        >
          {collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}
        </button>
      </div>

      <div className="mode-switcher">
        <button
          className={`mode-btn ${mode === '2d' ? 'active' : ''}`}
          onClick={() => onChangeMode('2d')}
        >
          <LayoutGrid size={15} />
          {!collapsed && <span>2D Workspace</span>}
        </button>
        <button
          className={`mode-btn ${mode === '3d' ? 'active' : ''}`}
          onClick={() => onChangeMode('3d')}
        >
          <Layers size={15} />
          {!collapsed && <span>3D AI Office</span>}
        </button>
      </div>

      <nav className="sidebar-nav">
        {!collapsed && <div className="nav-group-label">Phòng 01 · Booking (Thi)</div>}
        {navItems.map((item) => (
          <button
            key={item.id}
            className={`nav-item ${mode === '2d' && activeNav === item.id ? 'active' : ''}`}
            onClick={() => handleNavClick(item.id)}
            title={item.label}
          >
            {item.icon}
            {!collapsed && <span>{item.label}</span>}
            {!collapsed && item.badge !== undefined && item.badge > 0 && (
              <span
                className="nav-badge tabular"
                style={item.badgeDanger ? { background: '#ef4444', color: '#fff' } : undefined}
              >
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="theme-toggle-row">
          <button
            className={`theme-btn ${theme === 'light' ? 'active' : ''}`}
            onClick={() => onChangeTheme('light')}
          >
            <Sun size={14} />
            {!collapsed && <span>Light</span>}
          </button>
          <button
            className={`theme-btn ${theme === 'dark' ? 'active' : ''}`}
            onClick={() => onChangeTheme('dark')}
          >
            <Moon size={14} />
            {!collapsed && <span>Dark</span>}
          </button>
        </div>

        <div className="profile-row">
          <div className="profile-btn" style={{ cursor: 'default' }}>
            <span className="avatar-circle" style={{ background: '#C5E063', color: '#182219' }}>
              TH
            </span>
            {!collapsed && (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>Thi</div>
                <div style={{ fontSize: 11, color: '#9ca89d' }}>Booking KOC/KOL</div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              className="icon-btn-dark"
              onClick={onOpenBackup}
              title="Sao lưu / Khôi phục JSON & CSV"
            >
              <Settings size={15} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
