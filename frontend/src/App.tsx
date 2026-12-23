import { CheckCircle2, Menu, Moon, Plus, RefreshCw, Sun } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { portsApi } from "./api/portsApi";
import { AuditPage } from "./components/AuditPage";
import { CheckerPage } from "./components/CheckerPage";
import { OverviewPage } from "./components/OverviewPage";
import { PortModal } from "./components/PortModal";
import { RegistryPage } from "./components/RegistryPage";
import { ScannerPage } from "./components/ScannerPage";
import { Sidebar } from "./components/Sidebar";
import { useTheme } from "./hooks/useTheme";
import type {
  NavPage,
  PortAllocation,
  PortAuditLog,
  PortCategory,
  PortsSummary,
} from "./types/port";

const PAGE_HEADER: Record<NavPage, { title: string; subtitle: string }> = {
  overview: {
    title: "Dashboard Overview",
    subtitle: "Live port telemetry and pre-flight checks for Kussoriz projects",
  },
  registry: {
    title: "Port Registry",
    subtitle: "Search, edit, release, and monitor all registered project ports",
  },
  checker: {
    title: "Check & Reserve Port",
    subtitle: "Verify availability and auto-suggest free ports before starting new projects",
  },
  scanner: {
    title: "Workspace Scanner",
    subtitle: "Scan Kussoriz folders to discover and import configured ports",
  },
  audit: {
    title: "Activity Log",
    subtitle: "Chronological record of port reservations and modifications",
  },
};

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [currentPage, setCurrentPage] = useState<NavPage>("overview");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [apiOnline, setApiOnline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [ports, setPorts] = useState<PortAllocation[]>([]);
  const [summary, setSummary] = useState<PortsSummary | null>(null);
  const [auditLogs, setAuditLogs] = useState<PortAuditLog[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPort, setEditingPort] = useState<PortAllocation | null>(null);
  const [prefillPort, setPrefillPort] = useState<number | undefined>(undefined);
  const [prefillCategory, setPrefillCategory] = useState<PortCategory | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshAll = useCallback(async (notify = false) => {
    setLoading(true);
    try {
      const [healthy, listData, summaryData, logsData] = await Promise.all([
        portsApi.checkHealth(),
        portsApi.listPorts({ live: true }),
        portsApi.getSummary(),
        portsApi.getAuditLogs(60),
      ]);
      setApiOnline(healthy);
      setPorts(listData);
      setSummary(summaryData);
      setAuditLogs(logsData);
      if (notify) {
        showToast("Refreshed live port statuses");
      }
    } catch {
      setApiOnline(false);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void refreshAll(false);
  }, [refreshAll]);

  function handleOpenCreate(port?: number, category?: PortCategory): void {
    setEditingPort(null);
    setPrefillPort(port);
    setPrefillCategory(category);
    setModalOpen(true);
  }

  function handleOpenEdit(item: PortAllocation): void {
    setEditingPort(item);
    setPrefillPort(undefined);
    setPrefillCategory(undefined);
    setModalOpen(true);
  }

  async function handleDelete(item: PortAllocation): Promise<void> {
    const confirmed = window.confirm(
      `Release port :${item.port} (${item.projectName} / ${item.serviceName})?`
    );
    if (!confirmed) return;

    try {
      await portsApi.deletePort(item.id);
      showToast(`Released port :${item.port}`);
      await refreshAll(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to release port");
    }
  }

  function handleCopyUrl(url: string): void {
    void navigator.clipboard?.writeText(url);
    showToast(`Copied ${url}`);
  }

  const header = PAGE_HEADER[currentPage];

  return (
    <div className="app-shell">
      <Sidebar
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        totalPorts={ports.length}
        apiOnline={apiOnline}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-icon mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={17} />
            </button>
            <div style={{ minWidth: 0 }}>
              <h1 className="topbar-title">{header.title}</h1>
              <p className="topbar-subtitle">{header.subtitle}</p>
            </div>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn btn-icon"
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              type="button"
              className="btn"
              onClick={() => void refreshAll(true)}
              disabled={loading}
              title="Refresh live TCP status"
            >
              <RefreshCw size={14} className={loading ? "spin" : ""} />
              <span className="hide-mobile">Check Live</span>
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleOpenCreate()}
            >
              <Plus size={14} />
              <span>Reserve Port</span>
            </button>
          </div>
        </header>

        <main className="content-wrap">
          {!apiOnline && (
            <div className="alert alert-warning">
              <span>
                Backend API (:5011) is currently unreachable. Start the server with{" "}
                <code className="mono">npm run dev</code> inside the <code className="mono">PortDockDock</code> directory.
              </span>
              <button type="button" className="btn btn-sm" onClick={() => void refreshAll(false)}>
                Retry
              </button>
            </div>
          )}

          {currentPage === "overview" && (
            <OverviewPage
              summary={summary}
              ports={ports}
              onNavigate={setCurrentPage}
              onReserve={handleOpenCreate}
              onCopyUrl={handleCopyUrl}
            />
          )}

          {currentPage === "registry" && (
            <RegistryPage
              ports={ports}
              onEdit={handleOpenEdit}
              onDelete={(item) => void handleDelete(item)}
              onCopyUrl={handleCopyUrl}
            />
          )}

          {currentPage === "checker" && (
            <CheckerPage onReserve={handleOpenCreate} runtime={summary?.runtime} />
          )}

          {currentPage === "scanner" && (
            <ScannerPage
              workspaceRoot={summary?.runtime?.workspaceRoot}
              onImported={(msg) => {
                showToast(msg);
                void refreshAll(false);
              }}
              onReserveCandidate={handleOpenCreate}
            />
          )}

          {currentPage === "audit" && (
            <AuditPage
              logs={auditLogs}
              loading={loading}
              onRefresh={() => void refreshAll(false)}
            />
          )}
        </main>
      </div>

      <PortModal
        open={modalOpen}
        editing={editingPort}
        initialPort={prefillPort}
        initialCategory={prefillCategory}
        onClose={() => setModalOpen(false)}
        onSaved={(msg) => {
          showToast(msg);
          void refreshAll(false);
        }}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          <CheckCircle2 size={15} style={{ color: "var(--success)" }} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
