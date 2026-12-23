import {
  Activity,
  Anchor,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderSearch,
  LayoutDashboard,
  List,
  X,
} from "lucide-react";
import type { NavPage } from "../types/port";

interface SidebarProps {
  currentPage: NavPage;
  onNavigate: (page: NavPage) => void;
  totalPorts: number;
  apiOnline: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Dashboard Overview", icon: LayoutDashboard },
  { id: "registry", label: "Port Registry", icon: List },
  { id: "checker", label: "Check & Reserve", icon: CheckCircle2 },
  { id: "scanner", label: "Workspace Scanner", icon: FolderSearch },
  { id: "audit", label: "Activity Log", icon: Activity },
];

export function Sidebar({
  currentPage,
  onNavigate,
  totalPorts,
  apiOnline,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  return (
    <>
      <div
        className={`sidebar-backdrop ${mobileOpen ? "open" : ""}`}
        onClick={onCloseMobile}
        aria-hidden="true"
      />

      <aside
        className={`sidebar ${collapsed ? "collapsed" : ""} ${mobileOpen ? "mobile-open" : ""}`}
        aria-label="Primary Navigation"
      >
        <div className="sidebar-header">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <Anchor size={18} />
            </div>
            <div className="brand-text hide-when-collapsed">
              <div className="brand-title">PortDockDock</div>
              <div className="brand-sub">Kussoriz Registry</div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-icon desktop-collapse-btn"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          <button
            type="button"
            className="btn btn-icon mobile-menu-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <div className="sidebar-section-label hide-when-collapsed">Workspace</div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentPage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${active ? "active" : ""}`}
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                title={collapsed ? item.label : undefined}
              >
                <Icon size={17} style={{ flexShrink: 0 }} />
                <span className="hide-when-collapsed" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {item.label}
                </span>
                {item.id === "registry" && (
                  <span className="nav-count mono hide-when-collapsed">{totalPorts}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="status-card">
            <div className="status-row">
              <span className={`dot ${apiOnline ? "dot-live" : "dot-offline"}`} />
              <span className="hide-when-collapsed">
                {apiOnline ? "API Online :5011" : "API Offline"}
              </span>
            </div>
            <div className="status-meta mono hide-when-collapsed">
              SQLite WAL · 127.0.0.1
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
