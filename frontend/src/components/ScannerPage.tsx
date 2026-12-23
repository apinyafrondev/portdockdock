import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderCog,
  FolderPlus,
  FolderSearch,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { portsApi } from "../api/portsApi";
import type {
  PortCategory,
  ScanWorkspace,
  WorkspaceFolderItem,
  WorkspaceScanResult,
} from "../types/port";

interface ScannerPageProps {
  workspaceRoot?: string;
  onImported: (message: string) => void;
  onReserveCandidate: (port: number | undefined, category: PortCategory) => void;
}

export function ScannerPage({
  workspaceRoot,
  onImported,
  onReserveCandidate,
}: ScannerPageProps) {
  const [workspaces, setWorkspaces] = useState<ScanWorkspace[]>([]);
  const [loadingWorkspaces, setLoadingWorkspaces] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newPath, setNewPath] = useState("");
  const [addingWorkspace, setAddingWorkspace] = useState(false);

  const [activeWorkspaceId, setActiveWorkspaceId] = useState<number | null>(null);
  const [folderItems, setFolderItems] = useState<WorkspaceFolderItem[]>([]);
  const [folderSearch, setFolderSearch] = useState("");
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [savingFolders, setSavingFolders] = useState(false);

  const [scanResult, setScanResult] = useState<WorkspaceScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWorkspaces = useCallback(async (): Promise<void> => {
    setLoadingWorkspaces(true);
    try {
      const items = await portsApi.listWorkspaces();
      setWorkspaces(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load scan workspaces.");
    } finally {
      setLoadingWorkspaces(false);
    }
  }, []);

  const runPreviewScan = useCallback(async (): Promise<void> => {
    setError(null);
    setLoading(true);
    try {
      const result = await portsApi.scanWorkspace(true);
      setScanResult(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to scan workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function runImportAll(): Promise<void> {
    setError(null);
    setImporting(true);
    try {
      const result = await portsApi.scanWorkspace(false);
      setScanResult(result);
      onImported(
        result.importedCount > 0
          ? `Imported ${result.importedCount} project port(s) from selected workspaces.`
          : "All detected project ports are already registered."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import scanned ports.");
    } finally {
      setImporting(false);
    }
  }

  useEffect(() => {
    void loadWorkspaces();
    void runPreviewScan();
  }, [loadWorkspaces, runPreviewScan]);

  async function handleAddWorkspace(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!newPath.trim()) {
      setError("Enter a valid folder path to add a workspace.");
      return;
    }

    setError(null);
    setAddingWorkspace(true);
    try {
      await portsApi.createWorkspace({
        label: newLabel.trim() || undefined,
        path: newPath.trim(),
        enabled: true,
      });
      setNewLabel("");
      setNewPath("");
      await loadWorkspaces();
      await runPreviewScan();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add workspace.");
    } finally {
      setAddingWorkspace(false);
    }
  }

  async function handleToggleWorkspace(ws: ScanWorkspace): Promise<void> {
    setError(null);
    try {
      await portsApi.updateWorkspace(ws.id, { enabled: !ws.enabled });
      await loadWorkspaces();
      await runPreviewScan();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update workspace.");
    }
  }

  async function handleDeleteWorkspace(ws: ScanWorkspace): Promise<void> {
    const confirmed = window.confirm(`Remove scan workspace "${ws.label}" (${ws.path})?`);
    if (!confirmed) return;

    setError(null);
    try {
      await portsApi.deleteWorkspace(ws.id);
      if (activeWorkspaceId === ws.id) {
        setActiveWorkspaceId(null);
        setFolderItems([]);
      }
      await loadWorkspaces();
      await runPreviewScan();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete workspace.");
    }
  }

  async function handleOpenFolders(ws: ScanWorkspace): Promise<void> {
    if (activeWorkspaceId === ws.id) {
      setActiveWorkspaceId(null);
      setFolderItems([]);
      return;
    }

    setError(null);
    setActiveWorkspaceId(ws.id);
    setFolderSearch("");
    setLoadingFolders(true);
    try {
      const response = await portsApi.listWorkspaceFolders(ws.id);
      setFolderItems(response.folders);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load subfolders.");
      setFolderItems([]);
    } finally {
      setLoadingFolders(false);
    }
  }

  function handleToggleFolder(folderName: string): void {
    setFolderItems((prev) =>
      prev.map((item) =>
        item.folderName === folderName ? { ...item, included: !item.included } : item
      )
    );
  }

  function handleSetAllFiltered(included: boolean): void {
    const query = folderSearch.trim().toLowerCase();
    setFolderItems((prev) =>
      prev.map((item) => {
        if (query && !item.folderName.toLowerCase().includes(query)) {
          return item;
        }
        return { ...item, included };
      })
    );
  }

  async function handleSaveFolders(): Promise<void> {
    if (activeWorkspaceId === null) return;
    setError(null);
    setSavingFolders(true);
    try {
      await portsApi.updateWorkspaceFolders(
        activeWorkspaceId,
        folderItems.map((item) => ({
          folderName: item.folderName,
          included: item.included,
        }))
      );
      await loadWorkspaces();
      await runPreviewScan();
      onImported("Saved folder scan selection.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save folder selection.");
    } finally {
      setSavingFolders(false);
    }
  }

  const activeWorkspace = workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const filteredFolders = folderItems.filter((item) =>
    item.folderName.toLowerCase().includes(folderSearch.trim().toLowerCase())
  );

  const importableCount =
    scanResult?.candidates.filter((c) => c.detectedPort !== null && !c.alreadyRegistered).length ?? 0;

  return (
    <div className="list-stack" style={{ gap: 16 }}>
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Scan Workspaces</h2>
            <p className="card-desc">
              Configure one or more root folders and choose which subfolders should be scanned.
            </p>
          </div>
          <span className="badge badge-cat">
            {workspaces.filter((w) => w.enabled).length} / {workspaces.length} enabled
          </span>
        </div>

        <form
          onSubmit={handleAddWorkspace}
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(140px, 0.8fr) minmax(220px, 2fr) auto",
            gap: 8,
            marginBottom: 14,
          }}
        >
          <input
            type="text"
            className="input"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Label (optional)"
            aria-label="Workspace label"
          />
          <input
            type="text"
            className="input mono"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="Folder path (e.g. C:\dev\projects or ~/projects)"
            aria-label="Workspace folder path"
          />
          <button type="submit" className="btn btn-primary" disabled={addingWorkspace}>
            <FolderPlus size={14} />
            <span>{addingWorkspace ? "Adding..." : "Add"}</span>
          </button>
        </form>

        {error && (
          <div className="alert alert-danger" style={{ marginBottom: 14 }}>
            {error}
          </div>
        )}

        <div className="list-stack">
          {loadingWorkspaces && workspaces.length === 0 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Loading configured workspaces...
            </div>
          )}

          {!loadingWorkspaces && workspaces.length === 0 && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              No custom workspaces saved. Default fallback:{" "}
              <span className="mono">{workspaceRoot || "Current workspace parent"}</span>
            </div>
          )}

          {workspaces.map((ws) => (
            <div key={ws.id} className="list-item-box">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10, minWidth: 0, flex: 1 }}>
                <input
                  type="checkbox"
                  checked={ws.enabled}
                  onChange={() => void handleToggleWorkspace(ws)}
                  aria-label={`Enable scanning ${ws.label}`}
                  style={{ marginTop: 4, width: 15, height: 15 }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>{ws.label}</strong>
                    {ws.isDefault && <span className="badge badge-cat">Default</span>}
                    {!ws.exists && (
                      <span
                        className="badge"
                        style={{ background: "var(--warning-soft)", color: "var(--warning)" }}
                      >
                        <AlertTriangle size={11} />
                        <span>Missing</span>
                      </span>
                    )}
                  </div>
                  <div
                    className="mono"
                    style={{
                      fontSize: 12,
                      color: "var(--text-muted)",
                      marginTop: 2,
                      wordBreak: "break-all",
                    }}
                  >
                    {ws.path}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>
                    {ws.exists
                      ? `${ws.totalFolders} subfolders · ${ws.includedFolders} selected · ${ws.excludedFolders} excluded`
                      : "Path not found on this OS (skipped automatically during scan)"}
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${activeWorkspaceId === ws.id ? "btn-primary" : ""}`}
                  onClick={() => void handleOpenFolders(ws)}
                  disabled={!ws.exists}
                >
                  <FolderCog size={13} />
                  <span>Folders</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => void handleDeleteWorkspace(ws)}
                  title="Remove workspace"
                  aria-label={`Remove workspace ${ws.label}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {activeWorkspace && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Folder Selection: {activeWorkspace.label}</h2>
              <p className="card-desc mono">{activeWorkspace.path}</p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setActiveWorkspaceId(null);
                setFolderItems([]);
              }}
            >
              <X size={13} />
              <span>Close</span>
            </button>
          </div>

          <div
            style={{
              display: "flex",
              gap: 8,
              flexWrap: "wrap",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <input
              type="text"
              className="input"
              style={{ maxWidth: 260 }}
              value={folderSearch}
              onChange={(e) => setFolderSearch(e.target.value)}
              placeholder="Filter subfolders..."
              aria-label="Filter subfolders"
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleSetAllFiltered(true)}
              disabled={loadingFolders}
            >
              Select All
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleSetAllFiltered(false)}
              disabled={loadingFolders}
            >
              Deselect All
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleSaveFolders()}
              disabled={loadingFolders || savingFolders}
            >
              <Save size={13} />
              <span>{savingFolders ? "Saving..." : "Save Selection"}</span>
            </button>
          </div>

          {loadingFolders ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>Loading subfolders...</div>
          ) : filteredFolders.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              No subfolders match the current filter.
            </div>
          ) : (
            <div className="form-grid form-grid-2">
              {filteredFolders.map((item) => (
                <label
                  key={item.folderName}
                  className="list-item-box"
                  style={{ cursor: "pointer", justifyContent: "flex-start" }}
                >
                  <input
                    type="checkbox"
                    checked={item.included}
                    onChange={() => handleToggleFolder(item.folderName)}
                    style={{ width: 15, height: 15 }}
                  />
                  <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                    {item.folderName}
                  </span>
                  {item.isDefaultIgnored && (
                    <span className="badge badge-idle" style={{ marginLeft: "auto" }}>
                      default skip
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Workspace Auto-Scanner Results</h2>
            <p className="card-desc mono">
              {scanResult?.workspaces && scanResult.workspaces.length > 0
                ? `${scanResult.workspaces.length} targeted workspace(s)`
                : scanResult?.workspaceRoot || workspaceRoot || "Waiting for workspace scan..."}
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              onClick={() => void runPreviewScan()}
              disabled={loading || importing}
            >
              <RefreshCw size={13} className={loading ? "spin" : ""} />
              <span>{loading ? "Scanning..." : "Rescan"}</span>
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void runImportAll()}
              disabled={loading || importing || importableCount === 0}
            >
              <Download size={13} />
              <span>
                {importing ? "Importing..." : `Import Missing Ports (${importableCount})`}
              </span>
            </button>
          </div>
        </div>

        {scanResult && (
          <div
            style={{
              display: "flex",
              gap: 16,
              flexWrap: "wrap",
              fontSize: 12,
              color: "var(--text-muted)",
              marginBottom: 14,
            }}
          >
            <span>
              Workspaces:{" "}
              <strong className="mono">{scanResult.workspaces?.length ?? 1}</strong>
            </span>
            <span>
              Folders scanned: <strong className="mono">{scanResult.scannedFolders}</strong>
            </span>
            <span>
              Explicit ports detected:{" "}
              <strong className="mono">{scanResult.detectedWithPorts}</strong>
            </span>
            <span>
              Ready to import: <strong className="mono">{importableCount}</strong>
            </span>
          </div>
        )}

        <div className="list-stack">
          {!scanResult && loading && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              Scanning selected workspace directories...
            </div>
          )}

          {scanResult && scanResult.candidates.length === 0 && !loading && (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              No folders matched your enabled workspaces and folder selections.
            </div>
          )}

          {scanResult?.candidates.map((item) => (
            <div
              key={`${item.workspaceId ?? "default"}-${item.folderName}`}
              className="list-item-box"
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <FolderSearch size={14} style={{ color: "var(--text-muted)" }} />
                  <strong>{item.folderName}</strong>
                  <span className="badge badge-cat" data-cat={item.category}>
                    {item.category}
                  </span>
                  {item.workspaceLabel && (
                    <span className="badge badge-idle">{item.workspaceLabel}</span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                  {item.detectedPort !== null ? (
                    <>
                      Detected <strong className="mono">:{item.detectedPort}</strong> from{" "}
                      <span className="mono">{item.detectionSource}</span> · {item.techStack}
                    </>
                  ) : (
                    <>No fixed port found in config · {item.techStack}</>
                  )}
                </div>
              </div>

              <div>
                {item.detectedPort !== null ? (
                  item.alreadyRegistered ? (
                    <span className="badge badge-live">
                      <CheckCircle2 size={12} />
                      <span>
                        {item.conflictWith ? `In use by ${item.conflictWith}` : "Registered"}
                      </span>
                    </span>
                  ) : (
                    <span className="badge badge-cat">Pending Import (:{item.detectedPort})</span>
                  )
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onReserveCandidate(undefined, item.category)}
                  >
                    Assign Port
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
