import type {
  BedRecord,
  DoctorOrderRecord,
  IncidentAuditLogRecord,
  PatientRecord,
  PublicCamera,
  PublicIncident,
  PublicUser,
  RoomRecord,
  Stage1Status,
} from '../types/telecare';

export const TOKEN_KEY = 'aal_telecare_jwt_token';

const RAW_API_BASE = import.meta.env.VITE_API_BASE_URL as string | undefined;
const API_BASE = (RAW_API_BASE === undefined ? 'http://localhost:8000' : RAW_API_BASE).replace(
  /\/+$/,
  '',
);

const RAW_WS_BASE = import.meta.env.VITE_WS_BASE_URL as string | undefined;
const WS_BASE = (
  RAW_WS_BASE
    ? RAW_WS_BASE
    : API_BASE
      ? API_BASE.replace(/^http/, 'ws')
      : typeof window !== 'undefined'
        ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`
        : 'ws://localhost:8000'
).replace(/\/+$/, '');

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function buildMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('data:') || path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  const token = getStoredToken();
  const sep = path.includes('?') ? '&' : '?';
  const base = `${API_BASE}${path.startsWith('/') ? '' : '/'}${path}`;
  return token ? `${base}${sep}token=${encodeURIComponent(token)}` : base;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = `Lỗi máy chủ (${res.status})`;
    try {
      const data = (await res.json()) as { detail?: string | Array<{ msg?: string }> };
      if (typeof data.detail === 'string') {
        msg = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        msg = data.detail[0].msg;
      }
    } catch {
      // keep default message
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

export interface LoginResponseDTO {
  access_token: string;
  token_type: string;
  user: PublicUser;
}

export interface NurseOverviewDTO {
  room: RoomRecord;
  bed: BedRecord;
  camera: PublicCamera;
  patient: PatientRecord;
  pending_incidents_count: number;
  issued_orders_count: number;
  total_incidents_count: number;
}

export interface NurseMonitorDTO {
  room: RoomRecord;
  bed: BedRecord;
  camera: PublicCamera;
  patient: PatientRecord;
  primary_doctor: PublicUser | null;
  assigned_nurse: PublicUser | null;
  live_stage1_status: Stage1Status;
  active_incident: PublicIncident | null;
  timeline_logs: IncidentAuditLogRecord[];
}

export interface DoctorOverviewDTO {
  escalated_count: number;
  order_issued_count: number;
  resolved_count: number;
  total_incidents_count: number;
}

export interface IncidentWithAuditDTO extends PublicIncident {
  audit_logs: IncidentAuditLogRecord[];
}

export interface PatientProfileResponseDTO {
  room: RoomRecord;
  bed: BedRecord;
  camera: PublicCamera;
  patient: PatientRecord;
  primary_doctor: PublicUser | null;
  assigned_nurse: PublicUser | null;
  incidents: PublicIncident[];
  orders: DoctorOrderRecord[];
}

export interface WSEnvelope {
  type: string;
  timestamp: string;
  data: Record<string, unknown>;
}

export const apiClient = {
  // Auth
  login: (username: string, password: string) =>
    apiFetch<LoginResponseDTO>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  getMe: () => apiFetch<PublicUser>('/api/auth/me'),

  // Nurse endpoints
  getNurseOverview: () => apiFetch<NurseOverviewDTO>('/api/nurse/overview'),
  getNurseMonitor: () => apiFetch<NurseMonitorDTO>('/api/nurse/monitor'),
  getNurseAlerts: () => apiFetch<PublicIncident[]>('/api/nurse/alerts'),
  getNursePatient: (id: string) =>
    apiFetch<PatientProfileResponseDTO>(`/api/nurse/patients/${encodeURIComponent(id)}`),
  getNurseIncident: (id: string) =>
    apiFetch<IncidentWithAuditDTO>(`/api/nurse/incidents/${encodeURIComponent(id)}`),
  getNurseHistory: (includeAll = true) =>
    apiFetch<PublicIncident[]>(`/api/nurse/history?include_all=${includeAll}`),
  muteIncident: (id: string, note?: string) =>
    apiFetch<PublicIncident>(`/api/nurse/incidents/${encodeURIComponent(id)}/mute`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  unmuteIncident: (id: string, note?: string) =>
    apiFetch<PublicIncident>(`/api/nurse/incidents/${encodeURIComponent(id)}/unmute`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),
  acknowledgeIncident: (id: string, nurse_note?: string) =>
    apiFetch<PublicIncident>(`/api/nurse/incidents/${encodeURIComponent(id)}/acknowledge`, {
      method: 'POST',
      body: JSON.stringify({ nurse_note }),
    }),
  verifyIncident: (
    id: string,
    payload: {
      decision: 'CONFIRMED_FALL' | 'FALSE_ALARM';
      false_alarm_reason?: string;
      nurse_note?: string;
    },
  ) =>
    apiFetch<PublicIncident>(`/api/nurse/incidents/${encodeURIComponent(id)}/verify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  escalateIncident: (id: string, nurse_note?: string) =>
    apiFetch<PublicIncident>(`/api/nurse/incidents/${encodeURIComponent(id)}/escalate`, {
      method: 'POST',
      body: JSON.stringify({ nurse_note }),
    }),
  getNurseOrders: () => apiFetch<DoctorOrderRecord[]>('/api/nurse/orders'),
  executeOrder: (
    orderId: string,
    payload: { status: 'IN_PROGRESS' | 'COMPLETED'; execution_note?: string; close_incident?: boolean },
  ) =>
    apiFetch<DoctorOrderRecord>(`/api/nurse/orders/${encodeURIComponent(orderId)}/execute`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getCameraCaptureStatus: () =>
    apiFetch<{
      capture_enabled: boolean;
      ai_mode: string;
      source_type?: 'camera' | 'video' | null;
      video_name?: string | null;
      video_paused?: boolean;
      video_stop_reason?: 'DETECTED' | 'EOF' | null;
    }>('/api/camera/status'),
  startNurseCamera: () =>
    apiFetch<{ capture_enabled: boolean; source_type: string | null; video_name: string | null }>(
      '/api/nurse/camera/start',
      { method: 'POST' },
    ),
  uploadNurseTestVideo: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<{
      capture_enabled: boolean;
      source_type: string | null;
      video_name: string | null;
    }>('/api/nurse/camera/upload-video', {
      method: 'POST',
      body: formData,
    });
  },
  replayNurseTestVideo: () =>
    apiFetch<{
      capture_enabled: boolean;
      source_type: string | null;
      video_name: string | null;
      video_paused: boolean;
      video_stop_reason: string | null;
    }>('/api/nurse/camera/replay-video', { method: 'POST' }),
  resetNurseDemoLogs: () =>
    apiFetch<{ ok: boolean; deleted: Record<string, number> }>('/api/nurse/demo/reset-logs', {
      method: 'POST',
    }),
  stopNurseCamera: () =>
    apiFetch<{ capture_enabled: boolean; source_type: string | null; video_name: string | null }>(
      '/api/nurse/camera/stop',
      { method: 'POST' },
    ),

  // Doctor endpoints
  getDoctorOverview: () => apiFetch<DoctorOverviewDTO>('/api/doctor/overview'),
  getDoctorCases: (includeReviewed = true) =>
    apiFetch<PublicIncident[]>(`/api/doctor/cases?include_reviewed=${includeReviewed}`),
  getDoctorIncident: (id: string) =>
    apiFetch<IncidentWithAuditDTO>(`/api/doctor/incidents/${encodeURIComponent(id)}`),
  getDoctorPatient: (id: string) =>
    apiFetch<PatientProfileResponseDTO>(`/api/doctor/patients/${encodeURIComponent(id)}`),
  getDoctorHistory: (includeAll = true) =>
    apiFetch<PublicIncident[]>(`/api/doctor/history?include_all=${includeAll}`),
  createDoctorOrder: (
    incidentId: string,
    payload: { assessment_note?: string; order_content: string },
  ) =>
    apiFetch<DoctorOrderRecord>(`/api/doctor/cases/${encodeURIComponent(incidentId)}/orders`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDoctorOrders: () => apiFetch<DoctorOrderRecord[]>('/api/doctor/orders'),
  updateDoctorOrder: (
    orderId: string,
    payload: { status?: 'CANCELLED'; append_note?: string },
  ) =>
    apiFetch<DoctorOrderRecord>(`/api/doctor/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  // WebSocket
  connectAlertsWS: (token: string, onMessage: (env: WSEnvelope) => void): WebSocket => {
    const ws = new WebSocket(`${WS_BASE}/ws/alerts?token=${encodeURIComponent(token)}`);
    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as WSEnvelope;
        onMessage(parsed);
      } catch {
        // ignore malformed message
      }
    };
    return ws;
  },
};
