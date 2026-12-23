import { Copy, ExternalLink, Pencil, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { PortAllocation, PortCategory } from "../types/port";

interface RegistryPageProps {
  ports: PortAllocation[];
  onEdit: (item: PortAllocation) => void;
  onDelete: (item: PortAllocation) => void;
  onCopyUrl: (url: string) => void;
}

const CATEGORY_FILTERS: Array<PortCategory | "all"> = [
  "all",
  "frontend",
  "backend",
  "tool",
  "database",
  "fullstack",
  "other",
];

export function RegistryPage({ ports, onEdit, onDelete, onCopyUrl }: RegistryPageProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<PortCategory | "all">("all");
  const [liveOnly, setLiveOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ports.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (liveOnly && !item.isLive) return false;
      if (!q) return true;
      return (
        item.projectName.toLowerCase().includes(q) ||
        (item.folderName?.toLowerCase().includes(q) ?? false) ||
        item.serviceName.toLowerCase().includes(q) ||
        (item.techStack?.toLowerCase().includes(q) ?? false) ||
        String(item.port).includes(q)
      );
    });
  }, [ports, search, category, liveOnly]);

  return (
    <section className="card card-flush">
      <div className="table-toolbar">
        <div style={{ position: "relative", flex: "1 1 240px", maxWidth: 340 }}>
          <Search
            size={14}
            style={{
              position: "absolute",
              left: 11,
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
            }}
          />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: 32 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search project, port, tech stack..."
            aria-label="Search ports"
          />
        </div>

        <div className="filter-pills">
          {CATEGORY_FILTERS.map((cat) => (
            <button
              key={cat}
              type="button"
              className={`pill ${category === cat ? "active" : ""}`}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
          <button
            type="button"
            className={`pill ${liveOnly ? "active" : ""}`}
            onClick={() => setLiveOnly((prev) => !prev)}
          >
            Live Only
          </button>
        </div>
      </div>

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Port</th>
              <th>Project / Service</th>
              <th>Category</th>
              <th>Live Status</th>
              <th>Status</th>
              <th>Source</th>
              <th style={{ textAlign: "right" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--text-muted)" }}>
                  No port allocations match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map((item) => {
                const url = item.localUrl || `http://localhost:${item.port}`;
                return (
                  <tr key={item.id}>
                    <td className="port-number mono">:{item.port}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.projectName}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {item.serviceName}
                        {item.techStack ? ` · ${item.techStack}` : ""}
                      </div>
                    </td>
                    <td>
                      <span className="badge badge-cat" data-cat={item.category}>
                        {item.category}
                      </span>
                    </td>
                    <td>
                      {item.isLive ? (
                        <span className="badge badge-live">
                          <span className="dot dot-live" />
                          Running
                        </span>
                      ) : (
                        <span className="badge badge-idle">
                          <span className="dot dot-idle" />
                          Idle
                        </span>
                      )}
                    </td>
                    <td style={{ textTransform: "capitalize", fontSize: 12 }}>{item.status}</td>
                    <td className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                      {item.source}
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 5 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onCopyUrl(url)}
                          title="Copy local URL"
                          aria-label={`Copy URL for ${item.projectName}`}
                        >
                          <Copy size={13} />
                        </button>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm"
                          title="Open URL"
                          aria-label={`Open ${item.projectName}`}
                        >
                          <ExternalLink size={13} />
                        </a>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onEdit(item)}
                          title="Edit allocation"
                          aria-label={`Edit ${item.projectName}`}
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onDelete(item)}
                          title="Release port"
                          aria-label={`Release port ${item.port}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
