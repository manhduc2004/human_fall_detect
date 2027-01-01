export type UserRole = 'NURSE' | 'DOCTOR';
export type ActorRoleSnapshot = 'NURSE' | 'DOCTOR' | 'SYSTEM';

export type CameraStatus = 'ONLINE' | 'RECONNECTING' | 'OFFLINE';

export type Stage1Status =
  | 'NORMAL'
  | 'RF_CANDIDATE'
  | 'VERIFYING'
  | 'FALL_CONFIRMED'
  | 'TIMEOUT'
  | 'MODEL_UNAVAILABLE';

export type Stage2Status =
  | 'NOT_STARTED'
  | 'PENDING_ANALYSIS'
  | 'COMPLETED'
  | 'TIMEOUT'
  | 'MODEL_UNAVAILABLE'
  | 'SKIPPED';

export type WorkflowStatus =
  | 'PENDING'
  | 'ACKNOWLEDGED'
  | 'FALSE_ALARM'
  | 'ESCALATED'
  | 'ORDER_ISSUED'
  | 'RESOLVED';

export type OrderStatus = 'ISSUED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type FallRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type PriorityLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type BedStatus = 'OCCUPIED' | 'AVAILABLE' | 'MAINTENANCE';
export type PoseMode = 'NORMAL' | 'ADL' | 'FALL';

export type AuditAction =
  | 'INCIDENT_CREATED'
  | 'STAGE2_UPDATED'
  | 'MUTED_ALERT'
  | 'UNMUTED_ALERT'
  | 'ACKNOWLEDGED'
  | 'MARKED_FALSE_ALARM'
  | 'CONFIRMED_FALL'
  | 'ESCALATED_TO_DOCTOR'
  | 'DOCTOR_ORDER_ADDED'
  | 'ORDER_UPDATED'
  | 'ORDER_CANCELLED'
  | 'ORDER_COMPLETED'
  | 'RESOLVED'
  | 'NOTE_UPDATED';

// ============================================================================
// DATABASE SCHEMA RECORDS (aal_telecare_stage3)
// ============================================================================
export interface UserRecord {
  user_id: string;
  username: string;
  /** Backend-only: NEVER render to UI */
  password_hash: string;
  full_name: string;
  role: UserRole;
  department: string;
  specialty: string | null;
  internal_ext: string;
  phone: string;
  shift_code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RoomRecord {
  room_id: string;
  room_code: string;
  room_name: string;
  building: string;
  floor: string;
  department: string;
  created_at: string;
}

export interface BedRecord {
  bed_id: string;
  room_id: string;
  bed_code: string;
  bed_label: string;
  status: BedStatus;
  created_at: string;
}

export interface CameraRecord {
  camera_id: string;
  camera_code: string;
  room_id: string;
  bed_id: string;
  stream_protocol: string;
  /** Backend-only: NEVER render to UI */
  stream_url_ref: string;
  resolution: string;
  target_fps: number;
  /** Backend-only: NEVER render to UI */
  roi_config: Record<string, unknown>;
  status: CameraStatus;
  last_heartbeat_at: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PatientRecord {
  patient_id: string;
  patient_code: string;
  full_name: string;
  dob: string;
  gender: string;
  fall_risk_level: FallRiskLevel;
  primary_doctor_id: string;
  emergency_contact_name: string;
  emergency_contact_phone: string;
  medical_summary: string;
  is_demo_data: boolean;
  created_at: string;
  updated_at: string;
}

export interface PatientBedAssignmentRecord {
  assignment_id: string;
  patient_id: string;
  bed_id: string;
  assigned_at: string;
  released_at: string | null;
  is_active: boolean;
}

export interface CareAssignmentRecord {
  care_assignment_id: string;
  patient_id: string;
  nurse_id: string;
  shift_code: string;
  started_at: string;
  ended_at: string | null;
  is_active: boolean;
}

export interface IncidentRecord {
  incident_id: string;
  /** Backend-only: NEVER render to UI */
  event_key: string;
  candidate_id: string;
  camera_id: string;
  room_id: string;
  bed_id: string;
  patient_id: string;
  detected_at: string;
  stream_timestamp_ms: number;
  stage1_status: Stage1Status;
  rf_score: number | null;
  gate_reason: string;
  stage2_status: Stage2Status;
  surface_label: string | null;
  surface_confidence: number | null;
  surface_updated_at: string | null;
  snapshot_path?: string | null;
  snapshot_url?: string | null;
  priority_level: PriorityLevel;
  workflow_status: WorkflowStatus;
  nurse_verified_fall: boolean | null;
  false_alarm_reason: string | null;
  nurse_note: string;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  verified_by: string | null;
  verified_at: string | null;
  escalated_to_doctor_id: string | null;
  escalated_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  /** Backend-only: NEVER render to UI */
  model_version_info: Record<string, string>;
  created_at: string;
  updated_at: string;
}

export interface DoctorOrderRecord {
  order_id: string;
  incident_id: string;
  patient_id: string;
  doctor_id: string;
  doctor_name?: string | null;
  assessment_note: string | null;
  order_content: string;
  status: OrderStatus;
  executed_by_nurse_id: string | null;
  executed_by_nurse_name?: string | null;
  executed_at: string | null;
  execution_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface IncidentAuditLogRecord {
  audit_id: string;
  incident_id: string;
  actor_id: string | null;
  actor_name?: string | null;
  actor_role_snapshot: ActorRoleSnapshot;
  action: AuditAction;
  from_status: WorkflowStatus | null;
  to_status: WorkflowStatus;
  note: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface AiPipelineLogRecord {
  log_id: string;
  camera_id: string;
  incident_id: string | null;
  source: 'STAGE1_AI' | 'STAGE2_AI' | 'CAMERA' | 'BACKEND';
  event_status: 'INFO' | 'WARNING' | 'ERROR' | 'TIMEOUT';
  /** Backend-only: NEVER render to UI */
  event_code: string;
  message: string;
  latency_ms: number;
  /** Backend-only: NEVER render to UI */
  raw_payload: Record<string, unknown>;
  created_at: string;
}

export interface TelecareDatabase {
  users: UserRecord[];
  rooms: RoomRecord[];
  beds: BedRecord[];
  cameras: CameraRecord[];
  patients: PatientRecord[];
  patient_bed_assignments: PatientBedAssignmentRecord[];
  care_assignments: CareAssignmentRecord[];
  incidents: IncidentRecord[];
  doctor_orders: DoctorOrderRecord[];
  incident_audit_logs: IncidentAuditLogRecord[];
  ai_pipeline_logs: AiPipelineLogRecord[];
}

// ============================================================================
// UI-SAFE PUBLIC DTOs (Backend-only fields stripped at service boundary)
// ============================================================================
export type PublicUser = Omit<UserRecord, 'password_hash'>;
export type PublicCamera = Omit<CameraRecord, 'stream_url_ref' | 'roi_config'>;
export type PublicIncident = Omit<IncidentRecord, 'event_key' | 'model_version_info'>;

export interface TelecareViewState {
  users: PublicUser[];
  rooms: RoomRecord[];
  beds: BedRecord[];
  cameras: PublicCamera[];
  patients: PatientRecord[];
  patient_bed_assignments: PatientBedAssignmentRecord[];
  care_assignments: CareAssignmentRecord[];
  incidents: PublicIncident[];
  doctor_orders: DoctorOrderRecord[];
  incident_audit_logs: IncidentAuditLogRecord[];
}

export interface AuthSession {
  user_id: string;
  role: UserRole;
}

export interface ToastItem {
  id: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'danger';
}
