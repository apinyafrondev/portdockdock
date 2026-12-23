import type {
  PortAllocation,
  PortAuditLog,
  PortCategory,
  PortCheckResult,
  PortFormPayload,
  PortsSummary,
  PortSuggestionResult,
  ScanWorkspace,
  WorkspaceFoldersResponse,
  WorkspaceScanResult,
} from "../types/port";

interface ApiSuccess<T> {
  data: T;
}

interface ApiFailure {
  error?: {
    code?: string;
    message?: string;
  };
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await response.json().catch(() => ({}))) as ApiSuccess<T> & ApiFailure;
  if (!response.ok) {
    throw new Error(payload.error?.message || `Request failed (${response.status})`);
  }

  return payload.data;
}

export const portsApi = {
  checkHealth: async (): Promise<boolean> => {
    try {
      const res = await fetch("/healthz");
      return res.ok;
    } catch {
      return false;
    }
  },

  listPorts: (params?: {
    search?: string;
    category?: PortCategory | "all";
    live?: boolean;
  }): Promise<PortAllocation[]> => {
    const searchParams = new URLSearchParams();
    if (params?.search) searchParams.set("search", params.search);
    if (params?.category && params.category !== "all") {
      searchParams.set("category", params.category);
    }
    if (params?.live !== false) searchParams.set("live", "true");
    const qs = searchParams.toString();
    return requestJson<PortAllocation[]>(`/api/ports${qs ? `?${qs}` : ""}`);
  },

  getSummary: (): Promise<PortsSummary> => {
    return requestJson<PortsSummary>("/api/ports/summary");
  },

  checkPort: (port: number): Promise<PortCheckResult> => {
    return requestJson<PortCheckResult>(`/api/ports/check?port=${encodeURIComponent(port)}`);
  },

  suggestPort: (category: PortCategory): Promise<PortSuggestionResult> => {
    return requestJson<PortSuggestionResult>(
      `/api/ports/suggest?category=${encodeURIComponent(category)}`
    );
  },

  createPort: (payload: PortFormPayload): Promise<PortAllocation> => {
    return requestJson<PortAllocation>("/api/ports", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updatePort: (id: number, payload: Partial<PortFormPayload>): Promise<PortAllocation> => {
    return requestJson<PortAllocation>(`/api/ports/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deletePort: (id: number): Promise<PortAllocation> => {
    return requestJson<PortAllocation>(`/api/ports/${id}`, {
      method: "DELETE",
    });
  },

  listWorkspaces: (): Promise<ScanWorkspace[]> => {
    return requestJson<ScanWorkspace[]>("/api/ports/workspaces");
  },

  createWorkspace: (payload: {
    label?: string;
    path: string;
    enabled?: boolean;
  }): Promise<ScanWorkspace> => {
    return requestJson<ScanWorkspace>("/api/ports/workspaces", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  updateWorkspace: (
    id: number,
    payload: { label?: string; path?: string; enabled?: boolean }
  ): Promise<ScanWorkspace> => {
    return requestJson<ScanWorkspace>(`/api/ports/workspaces/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  deleteWorkspace: (id: number): Promise<ScanWorkspace> => {
    return requestJson<ScanWorkspace>(`/api/ports/workspaces/${id}`, {
      method: "DELETE",
    });
  },

  listWorkspaceFolders: (id: number): Promise<WorkspaceFoldersResponse> => {
    return requestJson<WorkspaceFoldersResponse>(`/api/ports/workspaces/${id}/folders`);
  },

  updateWorkspaceFolders: (
    id: number,
    rules: Array<{ folderName: string; included: boolean }>
  ): Promise<WorkspaceFoldersResponse> => {
    return requestJson<WorkspaceFoldersResponse>(`/api/ports/workspaces/${id}/folders`, {
      method: "PUT",
      body: JSON.stringify({ rules }),
    });
  },

  scanWorkspace: (dryRun: boolean, workspaceIds?: number[]): Promise<WorkspaceScanResult> => {
    return requestJson<WorkspaceScanResult>("/api/ports/scan", {
      method: "POST",
      body: JSON.stringify({
        dryRun,
        ...(workspaceIds && workspaceIds.length > 0 ? { workspaceIds } : {}),
      }),
    });
  },

  getAuditLogs: (limit = 60): Promise<PortAuditLog[]> => {
    return requestJson<PortAuditLog[]>(`/api/ports/audit?limit=${limit}`);
  },
};
