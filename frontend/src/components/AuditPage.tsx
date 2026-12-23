import { Activity, RefreshCw } from "lucide-react";
import type { PortAuditLog } from "../types/port";

interface AuditPageProps {
  logs: PortAuditLog[];
  loading: boolean;
  onRefresh: () => void;
}

function formatTimestamp(iso: string): string {
  try {
    return new Intl.DateTimeFormat("th-TH", {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AuditPage({ logs, loading, onRefresh }: AuditPageProps) {
  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Port Activity Log</h2>
          <p className="card-desc">
            Audit trail of port reservations, updates, workspace imports, and releases.
          </p>
        </div>

        <button type="button" className="btn btn-sm" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={13} className={loading ? "spin" : ""} />
          <span>Refresh</span>
        </button>
      </div>

      {logs.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "12px 0" }}>
          No activity records yet.
        </div>
      ) : (
        <div className="list-stack">
          {logs.map((entry) => (
            <div key={entry.id} className="list-item-box">
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                <Activity size={15} style={{ marginTop: 2, color: "var(--primary)", flexShrink: 0 }} />
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="badge badge-cat mono">{entry.action}</span>
                    <strong>{entry.projectName}</strong>
                    <span className="port-number mono">:{entry.port}</span>
                  </div>
                  {entry.details && (
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                      {entry.details}
                    </div>
                  )}
                </div>
              </div>

              <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                {formatTimestamp(entry.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
