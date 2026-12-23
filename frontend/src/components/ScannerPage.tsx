import { CheckCircle2, Download, FolderSearch, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { portsApi } from "../api/portsApi";
import type { PortCategory, WorkspaceScanResult } from "../types/port";

interface ScannerPageProps {
  onImported: (message: string) => void;
  onReserveCandidate: (port: number | undefined, category: PortCategory) => void;
}

export function ScannerPage({ onImported, onReserveCandidate }: ScannerPageProps) {
  const [scanResult, setScanResult] = useState<WorkspaceScanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runPreviewScan(): Promise<void> {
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
  }

  async function runImportAll(): Promise<void> {
    setError(null);
    setImporting(true);
    try {
      const result = await portsApi.scanWorkspace(false);
      setScanResult(result);
      onImported(
        result.importedCount > 0
          ? `Imported ${result.importedCount} project port(s) from Kussoriz workspace.`
          : "All detected project ports are already registered."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to import scanned ports.");
    } finally {
      setImporting(false);
    }
  }

  useEffect(() => {
    void runPreviewScan();
  }, []);

  const importableCount =
    scanResult?.candidates.filter((c) => c.detectedPort !== null && !c.alreadyRegistered).length ?? 0;

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Kussoriz Workspace Auto-Scanner</h2>
          <p className="card-desc mono">
            {scanResult?.workspaceRoot || "/Users/sliverlab/workstation_mac/Kussoriz"}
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
              {importing
                ? "Importing..."
                : `Import Missing Ports (${importableCount})`}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="alert alert-danger" style={{ marginBottom: 14 }}>
          {error}
        </div>
      )}

      {scanResult && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: "var(--text-muted)", marginBottom: 14 }}>
          <span>Folders scanned: <strong className="mono">{scanResult.scannedFolders}</strong></span>
          <span>Explicit ports detected: <strong className="mono">{scanResult.detectedWithPorts}</strong></span>
          <span>Ready to import: <strong className="mono">{importableCount}</strong></span>
        </div>
      )}

      <div className="list-stack">
        {!scanResult && loading && (
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            Scanning Kussoriz workspace directories...
          </div>
        )}

        {scanResult?.candidates.map((item) => (
          <div key={item.folderName} className="list-item-box">
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <FolderSearch size={14} style={{ color: "var(--text-muted)" }} />
                <strong>{item.folderName}</strong>
                <span className="badge badge-cat" data-cat={item.category}>
                  {item.category}
                </span>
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
                    <span>{item.conflictWith ? `In use by ${item.conflictWith}` : "Registered"}</span>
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
  );
}
