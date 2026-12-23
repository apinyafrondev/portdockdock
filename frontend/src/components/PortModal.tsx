import { Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { portsApi } from "../api/portsApi";
import type {
  PortAllocation,
  PortCategory,
  PortFormPayload,
  PortProtocol,
  PortStatus,
} from "../types/port";

interface PortModalProps {
  open: boolean;
  editing: PortAllocation | null;
  initialPort?: number;
  initialCategory?: PortCategory;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function PortModal({
  open,
  editing,
  initialPort,
  initialCategory,
  onClose,
  onSaved,
}: PortModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [projectName, setProjectName] = useState("");
  const [folderName, setFolderName] = useState("");
  const [serviceName, setServiceName] = useState("main");
  const [port, setPort] = useState("3000");
  const [category, setCategory] = useState<PortCategory>("frontend");
  const [protocol, setProtocol] = useState<PortProtocol>("http");
  const [status, setStatus] = useState<PortStatus>("active");
  const [techStack, setTechStack] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setError(null);
      if (editing) {
        setProjectName(editing.projectName);
        setFolderName(editing.folderName ?? "");
        setServiceName(editing.serviceName);
        setPort(String(editing.port));
        setCategory(editing.category);
        setProtocol(editing.protocol);
        setStatus(editing.status);
        setTechStack(editing.techStack ?? "");
        setNotes(editing.notes ?? "");
      } else {
        const nextCat = initialCategory ?? "frontend";
        setProjectName("");
        setFolderName("");
        setServiceName("main");
        setCategory(nextCat);
        setProtocol("http");
        setStatus("active");
        setTechStack("");
        setNotes("");
        if (initialPort) {
          setPort(String(initialPort));
        } else {
          setPort("3000");
          void handleSuggest(nextCat);
        }
      }

      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, editing, initialPort, initialCategory]);

  async function handleSuggest(targetCategory: PortCategory): Promise<void> {
    setSuggesting(true);
    try {
      const result = await portsApi.suggestPort(targetCategory);
      setPort(String(result.suggestedPort));
    } catch {
      // Keep current port value if suggestion fails
    } finally {
      setSuggesting(false);
    }
  }

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    setError(null);

    const parsedPort = Number.parseInt(port, 10);
    if (Number.isNaN(parsedPort) || parsedPort < 1024 || parsedPort > 65535) {
      setError("Port must be an integer between 1024 and 65535.");
      return;
    }

    const payload: PortFormPayload = {
      projectName: projectName.trim(),
      folderName: folderName.trim() || null,
      serviceName: serviceName.trim() || "main",
      port: parsedPort,
      category,
      protocol,
      status,
      techStack: techStack.trim() || null,
      notes: notes.trim() || null,
      source: "manual",
    };

    setSubmitting(true);
    try {
      if (editing) {
        await portsApi.updatePort(editing.id, payload);
        onSaved(`Updated ${payload.projectName} (:${payload.port})`);
      } else {
        await portsApi.createPort(payload);
        onSaved(`Reserved port :${payload.port} for ${payload.projectName}`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save port allocation.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <form onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <h2 className="card-title">{editing ? "Edit Port Allocation" : "Reserve New Port"}</h2>
            <p className="card-desc">
              {editing
                ? "Modify project metadata or reassign its local port."
                : "Register a new Kussoriz project port into HarborPorts SQLite."}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-icon"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          <div className="form-grid form-grid-2">
            <div>
              <label className="field-label" htmlFor="port-project">
                Project Name *
              </label>
              <input
                id="port-project"
                className="input"
                required
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder="e.g. kussoriz_billing"
              />
            </div>

            <div>
              <label className="field-label" htmlFor="port-service">
                Service Name *
              </label>
              <input
                id="port-service"
                className="input"
                required
                value={serviceName}
                onChange={(e) => setServiceName(e.target.value)}
                placeholder="frontend / backend / api"
              />
            </div>
          </div>

          <div className="form-grid form-grid-2">
            <div>
              <label className="field-label" htmlFor="port-category">
                Category
              </label>
              <select
                id="port-category"
                className="select"
                value={category}
                onChange={(e) => {
                  const next = e.target.value as PortCategory;
                  setCategory(next);
                  if (!editing) {
                    void handleSuggest(next);
                  }
                }}
              >
                <option value="frontend">Frontend (3000-3999)</option>
                <option value="backend">Backend / API (4000-4999)</option>
                <option value="tool">Tool / Admin (5010-5999)</option>
                <option value="database">Database / Infra (6000-6999)</option>
                <option value="fullstack">Fullstack (7000-7999)</option>
                <option value="other">Other (8000-8999)</option>
              </select>
            </div>

            <div>
              <div className="field-label">
                <label htmlFor="port-number">Port Number *</label>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "2px 7px", fontSize: 11 }}
                  onClick={() => void handleSuggest(category)}
                  disabled={suggesting}
                >
                  <Sparkles size={11} />
                  <span>{suggesting ? "Finding..." : "Suggest"}</span>
                </button>
              </div>
              <input
                id="port-number"
                type="number"
                min={1024}
                max={65535}
                required
                className="input mono"
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid form-grid-2">
            <div>
              <label className="field-label" htmlFor="port-status">
                Status
              </label>
              <select
                id="port-status"
                className="select"
                value={status}
                onChange={(e) => setStatus(e.target.value as PortStatus)}
              >
                <option value="active">Active</option>
                <option value="reserved">Reserved</option>
                <option value="deprecated">Deprecated</option>
              </select>
            </div>

            <div>
              <label className="field-label" htmlFor="port-protocol">
                Protocol
              </label>
              <select
                id="port-protocol"
                className="select"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as PortProtocol)}
              >
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
                <option value="tcp">TCP</option>
                <option value="ws">WebSocket</option>
              </select>
            </div>
          </div>

          <div className="form-grid form-grid-2">
            <div>
              <label className="field-label" htmlFor="port-folder">
                Folder Name
              </label>
              <input
                id="port-folder"
                className="input"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder="Optional Kussoriz folder"
              />
            </div>

            <div>
              <label className="field-label" htmlFor="port-stack">
                Tech Stack
              </label>
              <input
                id="port-stack"
                className="input"
                value={techStack}
                onChange={(e) => setTechStack(e.target.value)}
                placeholder="React + Vite, Node.js + Hono"
              />
            </div>
          </div>

          <div>
            <label className="field-label" htmlFor="port-notes">
              Notes
            </label>
            <textarea
              id="port-notes"
              className="textarea"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional usage notes or environment details"
            />
          </div>

          {error && <div className="alert alert-danger">{error}</div>}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Saving..." : editing ? "Save Changes" : "Save & Reserve"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
