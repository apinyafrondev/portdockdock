import {
  ArrowRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Radio,
  Server,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { portsApi } from "../api/portsApi";
import type {
  NavPage,
  PortAllocation,
  PortCategory,
  PortCheckResult,
  PortsSummary,
} from "../types/port";

interface OverviewPageProps {
  summary: PortsSummary | null;
  ports: PortAllocation[];
  onNavigate: (page: NavPage) => void;
  onReserve: (port?: number, category?: PortCategory) => void;
  onCopyUrl: (url: string) => void;
}

export function OverviewPage({
  summary,
  ports,
  onNavigate,
  onReserve,
  onCopyUrl,
}: OverviewPageProps) {
  const [quickPort, setQuickPort] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<PortCheckResult | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const liveServices = ports.filter((item) => item.isLive);

  async function handleQuickCheck(event: FormEvent): Promise<void> {
    event.preventDefault();
    setCheckError(null);
    const parsed = Number.parseInt(quickPort, 10);
    if (Number.isNaN(parsed) || parsed < 1024 || parsed > 65535) {
      setCheckError("Enter a valid port number between 1024 and 65535.");
      setCheckResult(null);
      return;
    }

    setChecking(true);
    try {
      const result = await portsApi.checkPort(parsed);
      setCheckResult(result);
    } catch (err) {
      setCheckError(err instanceof Error ? err.message : "Port check failed.");
      setCheckResult(null);
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <section className="kpi-grid" aria-label="Summary Metrics">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total Registered</span>
            <Server size={15} />
          </div>
          <div className="kpi-value mono">{summary?.totalRegistered ?? ports.length}</div>
          <div className="kpi-sub">Ports tracked in SQLite</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Live Running Now</span>
            <Radio size={15} style={{ color: "var(--success)" }} />
          </div>
          <div className="kpi-value mono" style={{ color: "var(--success)" }}>
            {summary?.liveRunning ?? liveServices.length}
          </div>
          <div className="kpi-sub">Active TCP on localhost (IPv4 / IPv6)</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Idle / Reserved</span>
            <ShieldCheck size={15} />
          </div>
          <div className="kpi-value mono">
            {summary?.idleOrReserved ?? ports.length - liveServices.length}
          </div>
          <div className="kpi-sub">Registered standby slots</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Next Free Slots</span>
            <CheckCircle2 size={15} />
          </div>
          <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              className="btn btn-sm mono"
              onClick={() => onReserve(summary?.nextSuggested.frontend, "frontend")}
            >
              FE :{summary?.nextSuggested.frontend ?? 3000}
            </button>
            <button
              type="button"
              className="btn btn-sm mono"
              onClick={() => onReserve(summary?.nextSuggested.backend, "backend")}
            >
              BE :{summary?.nextSuggested.backend ?? 4000}
            </button>
          </div>
          <div className="kpi-sub">Click a slot to reserve</div>
        </div>
      </section>

      <section className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Quick Pre-flight Port Check</h2>
              <p className="card-desc">
                Verify both SQLite registry and live localhost TCP availability before assigning a port.
              </p>
            </div>
            <span className="badge badge-cat">AGENTS.md Enforced</span>
          </div>

          <form onSubmit={handleQuickCheck} style={{ display: "flex", gap: 8 }}>
            <input
              type="number"
              min={1024}
              max={65535}
              className="input mono"
              value={quickPort}
              onChange={(e) => setQuickPort(e.target.value)}
              placeholder="Enter port number (e.g. 3005, 4001)"
              aria-label="Port number to check"
            />
            <button type="submit" className="btn btn-primary" disabled={checking}>
              {checking ? "Checking..." : "Check Port"}
            </button>
          </form>

          {checkError && (
            <div className="alert alert-danger" style={{ marginTop: 12 }}>
              {checkError}
            </div>
          )}

          {checkResult && (
            <div
              className={`alert ${checkResult.available ? "alert-success" : "alert-danger"}`}
              style={{ marginTop: 12 }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {checkResult.available ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
                <span>
                  {checkResult.available ? (
                    <>
                      <strong className="mono">:{checkResult.port}</strong> is free in SQLite and not listening on OS.
                    </>
                  ) : checkResult.allocation ? (
                    <>
                      <strong className="mono">:{checkResult.port}</strong> is reserved by{" "}
                      <strong>
                        {checkResult.allocation.projectName} ({checkResult.allocation.serviceName})
                      </strong>
                      {checkResult.isLive ? " and is currently running." : "."}
                    </>
                  ) : (
                    <>
                      <strong className="mono">:{checkResult.port}</strong> is not in SQLite, but an active OS process is listening on it.
                    </>
                  )}
                </span>
              </div>

              {checkResult.available && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onReserve(checkResult.port)}
                >
                  Reserve :{checkResult.port}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Port Ranges by Category</h2>
              <p className="card-desc">Allocation distribution across Kussoriz ranges</p>
            </div>
          </div>

          <div className="list-stack">
            {(summary?.byCategory ?? []).slice(0, 5).map((item) => {
              const total = Math.max(summary?.totalRegistered ?? 1, 1);
              const pct = item.count === 0 ? 0 : Math.max(8, Math.round((item.count / total) * 100));
              return (
                <div key={item.category}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: 12,
                      marginBottom: 5,
                    }}
                  >
                    <span>
                      <strong>{item.label}</strong>{" "}
                      <span className="mono" style={{ color: "var(--text-muted)" }}>
                        ({item.start}-{item.end})
                      </span>
                    </span>
                    <span className="mono">
                      {item.count} ({item.liveCount} live)
                    </span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Live Running Services ({liveServices.length})</h2>
            <p className="card-desc">Registered services currently accepting connections on localhost (IPv4 / IPv6)</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => onNavigate("registry")}>
            <span>View Full Registry</span>
            <ArrowRight size={14} />
          </button>
        </div>

        {liveServices.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            No registered services detected as currently listening.
          </div>
        ) : (
          <div className="equal-grid">
            {liveServices.map((item) => {
              const targetUrl = item.localUrl || `http://localhost:${item.port}`;
              return (
                <div key={item.id} className="list-item-box">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="port-number mono">:{item.port}</span>
                      <strong>{item.projectName}</strong>
                      <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        ({item.serviceName})
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {item.techStack || item.category}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="badge badge-live">
                      <span className="dot dot-live" />
                      Running
                    </span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onCopyUrl(targetUrl)}
                      title="Copy local URL"
                    >
                      <Copy size={12} />
                    </button>
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                      title="Open in new tab"
                    >
                      <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
