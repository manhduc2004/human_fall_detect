import type { ReactNode, RefObject } from 'react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ApiError,
  apiClient,
  getStoredToken,
  setStoredToken,
} from '../services/apiClient';
import type { WSEnvelope } from '../services/apiClient';
import type {
  AuthSession,
  BedRecord,
  DoctorOrderRecord,
  IncidentAuditLogRecord,
  PatientRecord,
  PoseMode,
  PublicCamera,
  PublicIncident,
  PublicUser,
  RoomRecord,
  Stage1Status,
  TelecareViewState,
  ToastItem,
  UserRole,
} from '../types/telecare';
import { playDoubleBeep } from '../utils/audio';
import { uid } from '../utils/format';

const EMPTY_ROOM: RoomRecord = {
  room_id: '',
  room_code: 'ROOM-01',
  room_name: 'Phòng 01',
  building: 'Tòa A',
  floor: 'Tầng 3',
  department: 'Khoa Lão khoa',
  created_at: '',
};

const EMPTY_BED: BedRecord = {
  bed_id: '',
  room_id: '',
  bed_code: 'BED-01',
  bed_label: 'Giường 01',
  status: 'OCCUPIED',
  created_at: '',
};

const EMPTY_CAMERA: PublicCamera = {
  camera_id: '',
  camera_code: 'CAM-P01-G01',
  room_id: '',
  bed_id: '',
  stream_protocol: 'RTSP',
  resolution: '1280x720',
  target_fps: 25,
  status: 'OFFLINE',
  last_heartbeat_at: '',
  is_active: true,
  created_at: '',
  updated_at: '',
};

const EMPTY_PATIENT: PatientRecord = {
  patient_id: '',
  patient_code: 'PT-001',
  full_name: 'Nguyễn Minh An',
  dob: '1948-05-12',
  gender: 'Nam',
  fall_risk_level: 'HIGH',
  primary_doctor_id: '',
  emergency_contact_name: '',
  emergency_contact_phone: '',
  medical_summary: '',
  is_demo_data: true,
  created_at: '',
  updated_at: '',
};

const EMPTY_VIEW: TelecareViewState = {
  users: [],
  rooms: [EMPTY_ROOM],
  beds: [EMPTY_BED],
  cameras: [EMPTY_CAMERA],
  patients: [EMPTY_PATIENT],
  patient_bed_assignments: [],
  care_assignments: [],
  incidents: [],
  doctor_orders: [],
  incident_audit_logs: [],
};

interface TelecareContextValue {
  view: TelecareViewState;
  session: AuthSession | null;
  currentUser: PublicUser | null;
  authReady: boolean;
  wsConnected: boolean;
  room: RoomRecord;
  bed: BedRecord;
  camera: PublicCamera;
  patient: PatientRecord;
  primaryDoctor: PublicUser | undefined;
  assignedNurse: PublicUser | undefined;
  activeIncident: PublicIncident | null;
  timelineLogs: IncidentAuditLogRecord[];
  pendingCount: number;
  escalatedCount: number;
  openOrdersCount: number;

  // Live UI state
  soundEnabled: boolean;
  stage1Status: Stage1Status;
  videoPaused: boolean;
  videoStopReason: 'DETECTED' | 'EOF' | null;
  poseMode: PoseMode;
  streamSeconds: number;
  toasts: ToastItem[];
  drawerIncidentId: string | null;
  falseAlarmTargetId: string | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;

  // Helpers
  getUserName: (userId: string | null) => string;
  addToast: (message: string, type?: ToastItem['type']) => void;
  setDrawerIncidentId: (id: string | null) => void;
  openFalseAlarmModal: (incidentId: string, nurseNote?: string) => void;
  closeFalseAlarmModal: () => void;
  refreshData: () => Promise<void>;
  setVideoStatus: (paused: boolean, reason: 'DETECTED' | 'EOF' | null) => void;
  loadPatientDetail: (patientRef: string) => Promise<PatientRecord | null>;
  loadIncidentAuditLogs: (incidentId: string) => Promise<IncidentAuditLogRecord[]>;

  // Auth
  login: (
    username: string,
    password: string,
  ) => Promise<{ ok: boolean; role?: UserRole; error?: string }>;
  logout: () => void;

  // Sound toggle (logs MUTED_ALERT without changing workflow_status)
  toggleSound: () => void;

  // Nurse actions
  nurseAcknowledge: (incidentId: string, nurseNote: string) => Promise<void>;
  nurseConfirmFall: (incidentId: string, nurseNote: string) => Promise<void>;
  submitFalseAlarm: (reason: string) => Promise<void>;
  nurseEscalate: (incidentId: string, nurseNote: string) => Promise<void>;
  nurseStartOrder: (orderId: string) => Promise<void>;
  nurseCompleteOrderAndResolve: (order: DoctorOrderRecord, executionNote: string) => Promise<void>;
  nurseResetDemoLogs: () => Promise<void>;

  // Doctor actions
  doctorSubmitOrder: (
    incidentId: string,
    assessmentNote: string,
    orderContent: string,
  ) => Promise<boolean>;
  doctorAppendOrderNote: (orderId: string, extraNote: string) => Promise<void>;
  doctorCancelOrder: (orderId: string) => Promise<void>;
}

const TelecareContext = createContext<TelecareContextValue | null>(null);

export function TelecareProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<TelecareViewState>(EMPTY_VIEW);
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null);
  const [authReady, setAuthReady] = useState(() => !getStoredToken());
  const [wsConnected, setWsConnected] = useState(false);

  const [primaryDoctor, setPrimaryDoctor] = useState<PublicUser | undefined>(undefined);
  const [assignedNurse, setAssignedNurse] = useState<PublicUser | undefined>(undefined);
  const [timelineLogs, setTimelineLogs] = useState<IncidentAuditLogRecord[]>([]);

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [stage1Status, setStage1Status] = useState<Stage1Status>('NORMAL');
  const [videoPaused, setVideoPaused] = useState(false);
  const [videoStopReason, setVideoStopReason] = useState<'DETECTED' | 'EOF' | null>(null);
  const [poseMode, setPoseMode] = useState<PoseMode>('NORMAL');
  const [streamSeconds, setStreamSeconds] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [drawerIncidentId, setDrawerIncidentId] = useState<string | null>(null);
  const [falseAlarmTargetId, setFalseAlarmTargetId] = useState<string | null>(null);
  const [falseAlarmNurseNote, setFalseAlarmNurseNote] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const addToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = uid('t');
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const session: AuthSession | null = useMemo(
    () => (currentUser ? { user_id: currentUser.user_id, role: currentUser.role } : null),
    [currentUser],
  );

  // Stream elapsed clock while camera is ONLINE
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (view.cameras[0]?.status === 'ONLINE') {
        setStreamSeconds((s) => s + 1);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [view.cameras]);

  // Fetch initial role-scoped data from FastAPI backend
  const fetchAllForRole = useCallback(async (user: PublicUser) => {
    if (user.role === 'NURSE') {
      const [monitor, alerts, orders] = await Promise.all([
        apiClient.getNurseMonitor(),
        apiClient.getNurseAlerts(),
        apiClient.getNurseOrders(),
      ]);
      const usersList: PublicUser[] = [user];
      if (monitor.primary_doctor) usersList.push(monitor.primary_doctor);
      if (monitor.assigned_nurse && monitor.assigned_nurse.user_id !== user.user_id) {
        usersList.push(monitor.assigned_nurse);
      }
      setPrimaryDoctor(monitor.primary_doctor || undefined);
      setAssignedNurse(monitor.assigned_nurse || undefined);
      setStage1Status(monitor.live_stage1_status);
      setPoseMode(monitor.live_stage1_status === 'FALL_CONFIRMED' ? 'FALL' : 'NORMAL');
      setTimelineLogs(monitor.timeline_logs);
      setView({
        users: usersList,
        rooms: [monitor.room],
        beds: [monitor.bed],
        cameras: [monitor.camera],
        patients: [monitor.patient],
        patient_bed_assignments: [],
        care_assignments: [],
        incidents: alerts,
        doctor_orders: orders,
        incident_audit_logs: monitor.timeline_logs,
      });
    } else {
      const [cases, orders, profile] = await Promise.all([
        apiClient.getDoctorCases(true),
        apiClient.getDoctorOrders(),
        apiClient.getDoctorPatient('PT-001'),
      ]);
      const usersList: PublicUser[] = [user];
      if (profile.primary_doctor && profile.primary_doctor.user_id !== user.user_id) {
        usersList.push(profile.primary_doctor);
      }
      if (profile.assigned_nurse) usersList.push(profile.assigned_nurse);
      setPrimaryDoctor(profile.primary_doctor || user);
      setAssignedNurse(profile.assigned_nurse || undefined);
      setView({
        users: usersList,
        rooms: [profile.room],
        beds: [profile.bed],
        cameras: [profile.camera],
        patients: [profile.patient],
        patient_bed_assignments: [],
        care_assignments: [],
        incidents: profile.incidents.length ? profile.incidents : cases,
        doctor_orders: orders,
        incident_audit_logs: [],
      });
    }
  }, []);

  const refreshData = useCallback(async () => {
    if (!currentUser) return;
    try {
      await fetchAllForRole(currentUser);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setStoredToken(null);
        setCurrentUser(null);
      }
    }
  }, [currentUser, fetchAllForRole]);

  // Restore session on app boot
  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!token) {
      return;
    }
    apiClient
      .getMe()
      .then(async (user) => {
        if (!active) return;
        setCurrentUser(user);
        await fetchAllForRole(user);
      })
      .catch(() => {
        if (!active) return;
        setStoredToken(null);
        setCurrentUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, [fetchAllForRole]);

  // Realtime WebSocket /ws/alerts connection with auto-reconnect
  useEffect(() => {
    if (!currentUser) {
      return;
    }
    const token = getStoredToken();
    if (!token) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closedByCleanup = false;

    const handleEnvelope = (env: WSEnvelope) => {
      const { type, data } = env;
      if (type === 'camera.status') {
        const cam = data as unknown as PublicCamera;
        setView((prev) => ({ ...prev, cameras: [cam] }));
      } else if (type === 'camera.video_status') {
        const paused = Boolean(data.video_paused);
        const reason = (data.reason as 'DETECTED' | 'EOF' | null) || null;
        setVideoPaused(paused);
        setVideoStopReason(reason);
        if (paused && reason === 'DETECTED') {
          addToast('Đã phát hiện ngã — tự động dừng video demo. Bấm "Bắt đầu lại" để chạy tiếp.', 'warning');
        } else if (paused && reason === 'EOF') {
          addToast('Video kiểm thử đã chạy hết 1 lượt. Bấm "Bắt đầu lại" để chạy lại.', 'info');
        }
      } else if (type === 'logs.cleared') {
        setView((prev) => ({
          ...prev,
          incidents: [],
          doctor_orders: [],
          incident_audit_logs: [],
        }));
        setTimelineLogs([]);
        setStage1Status('NORMAL');
        setPoseMode('NORMAL');
        setDrawerIncidentId(null);
        addToast('Đã xóa toàn bộ log sự cố & ảnh snapshot demo.', 'info');
      } else if (type === 'stage1.status') {
        const st = data.stage1_status as Stage1Status;
        setStage1Status(st);
        setPoseMode(st === 'FALL_CONFIRMED' ? 'FALL' : 'NORMAL');
      } else if (type === 'incident.created') {
        const inc = data as unknown as PublicIncident;
        setView((prev) => {
          const exists = prev.incidents.some((i) => i.incident_id === inc.incident_id);
          return {
            ...prev,
            incidents: exists
              ? prev.incidents.map((i) => (i.incident_id === inc.incident_id ? inc : i))
              : [inc, ...prev.incidents],
          };
        });
        setStage1Status('FALL_CONFIRMED');
        setPoseMode('FALL');
        if (soundEnabledRef.current) playDoubleBeep();
        addToast('Cảnh báo mới: AI phát hiện nghi ngờ té ngã tại Phòng 01 · Giường 01!', 'danger');
      } else if (type === 'incident.stage2_updated' || type === 'incident.updated') {
        const inc = data as unknown as PublicIncident;
        setView((prev) => {
          const exists = prev.incidents.some((i) => i.incident_id === inc.incident_id);
          return {
            ...prev,
            incidents: exists
              ? prev.incidents.map((i) => (i.incident_id === inc.incident_id ? inc : i))
              : [inc, ...prev.incidents],
          };
        });
        if (type === 'incident.stage2_updated') {
          addToast(
            inc.surface_label
              ? `Stage 2 hoàn tất: bề mặt "${inc.surface_label}".`
              : 'Stage 2 hoàn tất: chưa xác định bề mặt.',
            'info',
          );
        }
      } else if (type === 'order.created' || type === 'order.updated') {
        const ord = data as unknown as DoctorOrderRecord;
        setView((prev) => {
          const exists = prev.doctor_orders.some((o) => o.order_id === ord.order_id);
          return {
            ...prev,
            doctor_orders: exists
              ? prev.doctor_orders.map((o) => (o.order_id === ord.order_id ? ord : o))
              : [ord, ...prev.doctor_orders],
          };
        });
        if (type === 'order.created') {
          addToast('Có y lệnh mới từ Bác sĩ.', 'success');
        }
      }
    };

    const connect = () => {
      if (closedByCleanup) return;
      ws = apiClient.connectAlertsWS(token, handleEnvelope);
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [currentUser, addToast]);

  const room = view.rooms[0] || EMPTY_ROOM;
  const bed = view.beds[0] || EMPTY_BED;
  const camera = view.cameras[0] || EMPTY_CAMERA;
  const patient = view.patients[0] || EMPTY_PATIENT;

  const activeIncident = useMemo(
    () => view.incidents.find((i) => !['RESOLVED', 'FALSE_ALARM'].includes(i.workflow_status)) || null,
    [view.incidents],
  );

  const pendingCount = useMemo(
    () => view.incidents.filter((i) => i.workflow_status === 'PENDING').length,
    [view.incidents],
  );

  // AL10: Repeat reminder every 30s while NURSE has unacknowledged PENDING alerts
  useEffect(() => {
    if (currentUser?.role !== 'NURSE' || pendingCount === 0) return;
    const id = window.setInterval(() => {
      if (soundEnabledRef.current) {
        playDoubleBeep();
      }
      addToast(`Nhắc nhở: còn ${pendingCount} cảnh báo chưa tiếp nhận!`, 'danger');
    }, 30000);
    return () => window.clearInterval(id);
  }, [currentUser?.role, pendingCount, addToast]);
  const escalatedCount = useMemo(
    () => view.incidents.filter((i) => i.workflow_status === 'ESCALATED').length,
    [view.incidents],
  );
  const openOrdersCount = useMemo(
    () => view.doctor_orders.filter((o) => ['ISSUED', 'IN_PROGRESS'].includes(o.status)).length,
    [view.doctor_orders],
  );

  const getUserName = useCallback(
    (userId: string | null) => {
      if (!userId) return 'Hệ thống AI';
      return view.users.find((u) => u.user_id === userId)?.full_name || 'Nhân viên';
    },
    [view.users],
  );

  const loadPatientDetail = useCallback(
    async (patientRef: string): Promise<PatientRecord | null> => {
      if (!currentUser) return null;
      const res =
        currentUser.role === 'NURSE'
          ? await apiClient.getNursePatient(patientRef)
          : await apiClient.getDoctorPatient(patientRef);
      setView((prev) => ({
        ...prev,
        rooms: [res.room],
        beds: [res.bed],
        cameras: [res.camera],
        patients: [res.patient],
        incidents: res.incidents,
        doctor_orders: res.orders,
      }));
      return res.patient;
    },
    [currentUser],
  );

  const loadIncidentAuditLogs = useCallback(
    async (incidentId: string): Promise<IncidentAuditLogRecord[]> => {
      if (!currentUser) return [];
      const detail =
        currentUser.role === 'NURSE'
          ? await apiClient.getNurseIncident(incidentId)
          : await apiClient.getDoctorIncident(incidentId);
      setView((prev) => ({
        ...prev,
        incident_audit_logs: [
          ...prev.incident_audit_logs.filter((a) => a.incident_id !== incidentId),
          ...detail.audit_logs,
        ],
      }));
      return detail.audit_logs;
    },
    [currentUser],
  );

  const toggleSound = useCallback(() => {
    const next = !soundEnabledRef.current;
    setSoundEnabled(next);
    const targetInc = activeIncident || view.incidents[0];
    if (targetInc && currentUser?.role === 'NURSE') {
      const req = next
        ? apiClient.unmuteIncident(targetInc.incident_id)
        : apiClient.muteIncident(targetInc.incident_id);
      void req.then(() => refreshData()).catch(() => {});
    }
    addToast(
      next
        ? 'Đã bật lại âm báo.'
        : 'Đã tắt âm báo (chỉ ghi log MUTED_ALERT, không xác nhận sự cố).',
      next ? 'success' : 'warning',
    );
  }, [activeIncident, view.incidents, currentUser, refreshData, addToast]);

  // Keyboard shortcuts: M (mute/unmute), Esc (close modal/drawer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = (target?.tagName || '').toLowerCase();
      if (e.key === 'Escape') {
        setDrawerIncidentId(null);
        setFalseAlarmTargetId(null);
      } else if (
        e.key.toLowerCase() === 'm' &&
        currentUser &&
        !['input', 'textarea', 'select'].includes(tag)
      ) {
        toggleSound();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentUser, toggleSound]);

  // ---- AUTH ----
  const login = useCallback(
    async (username: string, password: string) => {
      try {
        const res = await apiClient.login(username, password);
        setStoredToken(res.access_token);
        setCurrentUser(res.user);
        await fetchAllForRole(res.user);
        addToast(`Đăng nhập thành công: ${res.user.full_name}`, 'success');
        return { ok: true, role: res.user.role };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể kết nối máy chủ backend.';
        return { ok: false, error: msg };
      }
    },
    [fetchAllForRole, addToast],
  );

  const setVideoStatus = useCallback((paused: boolean, reason: 'DETECTED' | 'EOF' | null) => {
    setVideoPaused(paused);
    setVideoStopReason(reason);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setCurrentUser(null);
    setWsConnected(false);
    setView(EMPTY_VIEW);
    setDrawerIncidentId(null);
    setFalseAlarmTargetId(null);
  }, []);

  // ---- NURSE ACTIONS ----
  const nurseAcknowledge = useCallback(
    async (incidentId: string, nurseNote: string) => {
      try {
        await apiClient.acknowledgeIncident(incidentId, nurseNote);
        await refreshData();
        addToast('Đã tiếp nhận cảnh báo.', 'success');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi tiếp nhận.', 'danger');
      }
    },
    [refreshData, addToast],
  );

  const nurseConfirmFall = useCallback(
    async (incidentId: string, nurseNote: string) => {
      try {
        await apiClient.verifyIncident(incidentId, {
          decision: 'CONFIRMED_FALL',
          nurse_note: nurseNote,
        });
        await refreshData();
        addToast(
          `Đã xác nhận ngã và tự động chuyển ca cho ${primaryDoctor?.full_name || 'Bác sĩ'}.`,
          'warning',
        );
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi xác nhận ngã.', 'danger');
      }
    },
    [primaryDoctor, refreshData, addToast],
  );

  const openFalseAlarmModal = useCallback((incidentId: string, nurseNote = '') => {
    setFalseAlarmTargetId(incidentId);
    setFalseAlarmNurseNote(nurseNote);
  }, []);

  const closeFalseAlarmModal = useCallback(() => {
    setFalseAlarmTargetId(null);
    setFalseAlarmNurseNote('');
  }, []);

  const submitFalseAlarm = useCallback(
    async (reason: string) => {
      if (!falseAlarmTargetId || !reason.trim()) return;
      try {
        await apiClient.verifyIncident(falseAlarmTargetId, {
          decision: 'FALSE_ALARM',
          false_alarm_reason: reason.trim(),
          nurse_note: falseAlarmNurseNote,
        });
        setFalseAlarmTargetId(null);
        setFalseAlarmNurseNote('');
        setStage1Status('NORMAL');
        setPoseMode('NORMAL');
        await refreshData();
        addToast('Đã đánh dấu báo nhầm và lưu lý do.', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi báo nhầm.', 'danger');
      }
    },
    [falseAlarmTargetId, falseAlarmNurseNote, refreshData, addToast],
  );

  const nurseEscalate = useCallback(
    async (incidentId: string, nurseNote: string) => {
      try {
        await apiClient.escalateIncident(incidentId, nurseNote);
        await refreshData();
        addToast(`Đã chuyển ca sang hàng đợi ${primaryDoctor?.full_name || 'Bác sĩ'}.`, 'warning');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi chuyển Bác sĩ.', 'danger');
      }
    },
    [primaryDoctor, refreshData, addToast],
  );

  const nurseStartOrder = useCallback(
    async (orderId: string) => {
      try {
        await apiClient.executeOrder(orderId, { status: 'IN_PROGRESS' });
        await refreshData();
        addToast('Đã chuyển y lệnh sang trạng thái Đang thực hiện.', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi cập nhật y lệnh.', 'danger');
      }
    },
    [refreshData, addToast],
  );

  const nurseCompleteOrderAndResolve = useCallback(
    async (order: DoctorOrderRecord, executionNote: string) => {
      try {
        await apiClient.executeOrder(order.order_id, {
          status: 'COMPLETED',
          execution_note: executionNote,
          close_incident: true,
        });
        setStage1Status('NORMAL');
        setPoseMode('NORMAL');
        await refreshData();
        addToast('Đã hoàn tất y lệnh và đóng sự cố.', 'success');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi hoàn tất y lệnh.', 'danger');
      }
    },
    [refreshData, addToast],
  );

  const nurseResetDemoLogs = useCallback(async () => {
    try {
      await apiClient.resetNurseDemoLogs();
      setView((prev) => ({
        ...prev,
        incidents: [],
        doctor_orders: [],
        incident_audit_logs: [],
      }));
      setTimelineLogs([]);
      setStage1Status('NORMAL');
      setPoseMode('NORMAL');
      setDrawerIncidentId(null);
      addToast('Đã xóa toàn bộ log sự cố, y lệnh & ảnh snapshot demo.', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : 'Lỗi xóa log demo.', 'danger');
    }
  }, [addToast]);

  // ---- DOCTOR ACTIONS ----
  const doctorSubmitOrder = useCallback(
    async (incidentId: string, assessmentNote: string, orderContent: string): Promise<boolean> => {
      if (!orderContent.trim()) {
        addToast('Vui lòng nhập nội dung y lệnh bắt buộc.', 'warning');
        return false;
      }
      try {
        await apiClient.createDoctorOrder(incidentId, {
          assessment_note: assessmentNote,
          order_content: orderContent.trim(),
        });
        await refreshData();
        addToast('Đã gửi đánh giá & y lệnh về cho Điều dưỡng.', 'success');
        return true;
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi gửi y lệnh.', 'danger');
        return false;
      }
    },
    [refreshData, addToast],
  );

  const doctorAppendOrderNote = useCallback(
    async (orderId: string, extraNote: string) => {
      if (!extraNote.trim()) return;
      try {
        await apiClient.updateDoctorOrder(orderId, { append_note: extraNote.trim() });
        await refreshData();
        addToast('Đã bổ sung ghi chú vào y lệnh.', 'success');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi bổ sung ghi chú.', 'danger');
      }
    },
    [refreshData, addToast],
  );

  const doctorCancelOrder = useCallback(
    async (orderId: string) => {
      try {
        await apiClient.updateDoctorOrder(orderId, { status: 'CANCELLED' });
        await refreshData();
        addToast('Đã hủy y lệnh.', 'info');
      } catch (err) {
        addToast(err instanceof Error ? err.message : 'Lỗi hủy y lệnh.', 'danger');
      }
    },
    [refreshData, addToast],
  );

  const value: TelecareContextValue = {
    view,
    session,
    currentUser,
    authReady,
    wsConnected,
    room,
    bed,
    camera,
    patient,
    primaryDoctor,
    assignedNurse,
    activeIncident,
    timelineLogs,
    pendingCount,
    escalatedCount,
    openOrdersCount,
    soundEnabled,
    stage1Status,
    videoPaused,
    videoStopReason,
    poseMode,
    streamSeconds,
    toasts,
    drawerIncidentId,
    falseAlarmTargetId,
    canvasRef,
    getUserName,
    addToast,
    setDrawerIncidentId,
    openFalseAlarmModal,
    closeFalseAlarmModal,
    refreshData,
    setVideoStatus,
    loadPatientDetail,
    loadIncidentAuditLogs,
    login,
    logout,
    toggleSound,
    nurseAcknowledge,
    nurseConfirmFall,
    submitFalseAlarm,
    nurseEscalate,
    nurseStartOrder,
    nurseCompleteOrderAndResolve,
    nurseResetDemoLogs,
    doctorSubmitOrder,
    doctorAppendOrderNote,
    doctorCancelOrder,
  };

  return <TelecareContext.Provider value={value}>{children}</TelecareContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTelecare(): TelecareContextValue {
  const ctx = useContext(TelecareContext);
  if (!ctx) {
    throw new Error('useTelecare must be used inside TelecareProvider');
  }
  return ctx;
}
