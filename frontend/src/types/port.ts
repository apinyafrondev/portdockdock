export type PortCategory =
  | "frontend"
  | "backend"
  | "fullstack"
  | "database"
  | "tool"
  | "other";

export type PortProtocol = "http" | "https" | "tcp" | "ws";
export type PortStatus = "active" | "reserved" | "deprecated";
export type PortSource = "manual" | "scanner" | "cli";

export interface PortAllocation {
  id: number;
  projectName: string;
  folderName: string | null;
  serviceName: string;
  port: number;
  category: PortCategory;
  protocol: PortProtocol;
  techStack: string | null;
  status: PortStatus;
  localUrl: string | null;
  notes: string | null;
  source: PortSource;
  createdAt: string;
  updatedAt: string;
  isLive: boolean;
}

export interface PortFormPayload {
  projectName: string;
  folderName?: string | null;
  serviceName: string;
  port: number;
  category: PortCategory;
  protocol: PortProtocol;
  techStack?: string | null;
  status: PortStatus;
  localUrl?: string | null;
  notes?: string | null;
  source?: PortSource;
}

export interface PortsSummary {
  totalRegistered: number;
  liveRunning: number;
  idleOrReserved: number;
  byCategory: Array<{
    category: PortCategory;
    label: string;
    start: number;
    end: number;
    count: number;
    liveCount: number;
  }>;
  nextSuggested: {
    frontend: number;
    backend: number;
    tool: number;
  };
}

export interface PortCheckResult {
  port: number;
  available: boolean;
  registered: boolean;
  isLive: boolean;
  allocation: Omit<PortAllocation, "isLive"> | null;
}

export interface PortSuggestionResult {
  category: PortCategory;
  range: { start: number; end: number; label: string };
  suggestedPort: number;
}

export interface ScannedProjectCandidate {
  folderName: string;
  projectName: string;
  detectedPort: number | null;
  category: PortCategory;
  techStack: string;
  detectionSource: string;
  alreadyRegistered: boolean;
  conflictWith: string | null;
  imported: boolean;
}

export interface WorkspaceScanResult {
  workspaceRoot: string;
  dryRun: boolean;
  scannedFolders: number;
  detectedWithPorts: number;
  importedCount: number;
  candidates: ScannedProjectCandidate[];
}

export interface PortAuditLog {
  id: number;
  action: "create" | "update" | "delete" | "scan_import" | "system_seed";
  port: number;
  projectName: string;
  details: string | null;
  createdAt: string;
}

export type NavPage = "overview" | "registry" | "checker" | "scanner" | "audit";
