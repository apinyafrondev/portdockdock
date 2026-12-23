import { CheckCircle2, Sparkles, Terminal, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { portsApi } from "../api/portsApi";
import type {
  PortCategory,
  PortCheckResult,
  PortSuggestionResult,
  RuntimeInfo,
} from "../types/port";

interface CheckerPageProps {
  onReserve: (port: number, category?: PortCategory) => void;
  runtime?: RuntimeInfo;
}

const SUGGEST_CATEGORIES: Array<{
  id: PortCategory;
  label: string;
  range: string;
}> = [
  { id: "frontend", label: "Frontend / Web", range: "3000 - 3999" },
  { id: "backend", label: "Backend / API", range: "4000 - 4999" },
  { id: "tool", label: "Tools / Admin", range: "5010 - 5999" },
  { id: "database", label: "Database / Infra", range: "6000 - 6999" },
  { id: "fullstack", label: "Fullstack", range: "7000 - 7999" },
  { id: "other", label: "Other Services", range: "8000 - 8999" },
];

export function CheckerPage({ onReserve, runtime }: CheckerPageProps) {
  const isWindows = runtime?.platform === "win32";
  const npmBin = isWindows ? "npm.cmd" : "npm";
  const projectPath = runtime?.projectRoot || "<path-to-harborports_manager>";
  const prefixArg = `--prefix "${projectPath}"`;
  const [portInput, setPortInput] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<PortCheckResult | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);

  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<PortSuggestionResult | null>(null);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  async function handleCheck(event: FormEvent): Promise<void> {
    event.preventDefault();
    setCheckError(null);
    const parsed = Number.parseInt(portInput, 10);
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
      setCheckError(err instanceof Error ? err.message : "Failed to check port.");
      setCheckResult(null);
    } finally {
      setChecking(false);
    }
  }

  async function handleSuggest(category: PortCategory): Promise<void> {
    setSuggestError(null);
    setSuggesting(true);
    try {
      const result = await portsApi.suggestPort(category);
      setSuggestion(result);
    } catch (err) {
      setSuggestError(err instanceof Error ? err.message : "Failed to suggest port.");
      setSuggestion(null);
    } finally {
      setSuggesting(false);
    }
  }

  return (
    <div className="equal-grid">
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Auto-Suggest Next Free Port</h2>
            <p className="card-desc">
              Pick a project category to find the next port free in both SQLite and localhost OS.
            </p>
          </div>
          <Sparkles size={16} style={{ color: "var(--primary)" }} />
        </div>

        <div className="form-grid form-grid-2">
          {SUGGEST_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="list-item-box"
              style={{ textAlign: "left", cursor: "pointer" }}
              onClick={() => void handleSuggest(item.id)}
              disabled={suggesting}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{item.label}</div>
                <div className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {item.range}
                </div>
              </div>
            </button>
          ))}
        </div>

        {suggestError && (
          <div className="alert alert-danger" style={{ marginTop: 14 }}>
            {suggestError}
          </div>
        )}

        {suggestion && (
          <div className="alert alert-success" style={{ marginTop: 14 }}>
            <div>
              <div style={{ fontSize: 11, opacity: 0.9 }}>
                Recommended for {suggestion.range.label}
              </div>
              <div className="mono" style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>
                :{suggestion.suggestedPort}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onReserve(suggestion.suggestedPort, suggestion.category)}
            >
              Reserve :{suggestion.suggestedPort}
            </button>
          </div>
        )}
      </section>

      <div className="list-stack">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Manual Port Lookup</h2>
              <p className="card-desc">Check whether a specific port is already allocated or active.</p>
            </div>
          </div>

          <form onSubmit={handleCheck} style={{ display: "flex", gap: 8 }}>
            <input
              type="number"
              min={1024}
              max={65535}
              className="input mono"
              value={portInput}
              onChange={(e) => setPortInput(e.target.value)}
              placeholder="e.g. 3047 or 4001"
              aria-label="Port number"
            />
            <button type="submit" className="btn btn-primary" disabled={checking}>
              {checking ? "Checking..." : "Verify"}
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
                      <strong className="mono">:{checkResult.port}</strong> is available.
                    </>
                  ) : checkResult.allocation ? (
                    <>
                      <strong className="mono">:{checkResult.port}</strong> is assigned to{" "}
                      <strong>
                        {checkResult.allocation.projectName} ({checkResult.allocation.serviceName})
                      </strong>
                      .
                    </>
                  ) : (
                    <>
                      <strong className="mono">:{checkResult.port}</strong> is currently occupied by an unregistered local process.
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
                  Reserve
                </button>
              )}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">CLI & Workspace Rule Reference</h2>
              <p className="card-desc">
                Commands enforced by Kussoriz/AGENTS.md before creating new websites or backends.
              </p>
            </div>
            <Terminal size={16} style={{ color: "var(--text-muted)" }} />
          </div>

          <pre className="code-block mono">
{`# Suggest next free port (works even if server is stopped)
${npmBin} ${prefixArg} run port:suggest -- frontend

# Check a specific port
${npmBin} ${prefixArg} run port:check -- 3005

# Register a new project port immediately
${npmBin} ${prefixArg} run port:register -- --project my_app --port 3005 --category frontend`}
          </pre>
        </section>
      </div>
    </div>
  );
}
