import type { LucideIcon } from 'lucide-react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  FileText,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
  VideoOff,
} from 'lucide-react';
import type {
  AuditAction,
  CameraStatus,
  FallRiskLevel,
  OrderStatus,
  Stage1Status,
  Stage2Status,
  WorkflowStatus,
} from '../types/telecare';

export interface BadgeMeta {
  label: string;
  bg: string;
  text: string;
  border: string;
  Icon: LucideIcon;
  spin?: boolean;
}

export const CAMERA_BADGE: Record<CameraStatus, BadgeMeta> = {
  ONLINE: {
    label: 'LIVE',
    bg: 'bg-[#F0FDF4]',
    text: 'text-[#16A34A]',
    border: 'border-[#BBF7D0]',
    Icon: Activity,
  },
  RECONNECTING: {
    label: 'Đang kết nối lại',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#D97706]',
    border: 'border-[#FDE68A]',
    Icon: RefreshCw,
    spin: true,
  },
  OFFLINE: {
    label: 'Mất kết nối camera',
    bg: 'bg-[#FEF2F2]',
    text: 'text-[#DC2626]',
    border: 'border-[#FECACA]',
    Icon: VideoOff,
  },
};

export const WORKFLOW_BADGE: Record<WorkflowStatus, BadgeMeta> = {
  PENDING: {
    label: 'Chờ điều dưỡng',
    bg: 'bg-[#FEF2F2]',
    text: 'text-[#DC2626]',
    border: 'border-[#FECACA]',
    Icon: AlertTriangle,
  },
  ACKNOWLEDGED: {
    label: 'Đã tiếp nhận',
    bg: 'bg-[#ECFEFF]',
    text: 'text-[#0E7490]',
    border: 'border-[#A5F3FC]',
    Icon: CheckCircle2,
  },
  FALSE_ALARM: {
    label: 'Báo nhầm',
    bg: 'bg-[#F1F5F9]',
    text: 'text-[#475569]',
    border: 'border-[#CBD5E1]',
    Icon: Ban,
  },
  ESCALATED: {
    label: 'Đã chuyển Bác sĩ',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#D97706]',
    border: 'border-[#FDE68A]',
    Icon: Stethoscope,
  },
  ORDER_ISSUED: {
    label: 'Đã có y lệnh',
    bg: 'bg-[#F0FDF4]',
    text: 'text-[#16A34A]',
    border: 'border-[#BBF7D0]',
    Icon: FileText,
  },
  RESOLVED: {
    label: 'Đã đóng sự cố',
    bg: 'bg-[#F0FDF4]',
    text: 'text-[#15803D]',
    border: 'border-[#BBF7D0]',
    Icon: ShieldCheck,
  },
};

export const STAGE1_BADGE: Record<Stage1Status, BadgeMeta> = {
  NORMAL: {
    label: 'Đang giám sát',
    bg: 'bg-[#F0FDF4]',
    text: 'text-[#16A34A]',
    border: 'border-[#BBF7D0]',
    Icon: CheckCircle2,
  },
  RF_CANDIDATE: {
    label: 'Nghi ngờ',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#D97706]',
    border: 'border-[#FDE68A]',
    Icon: AlertCircle,
  },
  VERIFYING: {
    label: 'Đang xác minh',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#B45309]',
    border: 'border-[#FCD34D]',
    Icon: RefreshCw,
    spin: true,
  },
  FALL_CONFIRMED: {
    label: 'AI xác nhận ngã',
    bg: 'bg-[#FEF2F2]',
    text: 'text-[#DC2626]',
    border: 'border-[#FECACA]',
    Icon: AlertTriangle,
  },
  TIMEOUT: {
    label: 'Cảnh báo AI tạm gián đoạn',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#D97706]',
    border: 'border-[#FDE68A]',
    Icon: Clock,
  },
  MODEL_UNAVAILABLE: {
    label: 'Cảnh báo AI tạm gián đoạn',
    bg: 'bg-[#F1F5F9]',
    text: 'text-[#475569]',
    border: 'border-[#CBD5E1]',
    Icon: AlertCircle,
  },
};

export const STAGE2_LABEL: Record<Stage2Status, string> = {
  NOT_STARTED: 'Chưa kích hoạt',
  PENDING_ANALYSIS: 'Đang phân tích bề mặt...',
  COMPLETED: 'Hoàn tất phân tích bề mặt',
  TIMEOUT: 'Chưa xác định bề mặt',
  MODEL_UNAVAILABLE: 'Chưa xác định bề mặt',
  SKIPPED: 'Chưa xác định bề mặt',
};

export const ORDER_BADGE: Record<OrderStatus, BadgeMeta> = {
  ISSUED: {
    label: 'Mới ban hành',
    bg: 'bg-[#ECFEFF]',
    text: 'text-[#0E7490]',
    border: 'border-[#A5F3FC]',
    Icon: FileText,
  },
  IN_PROGRESS: {
    label: 'Đang thực hiện',
    bg: 'bg-[#FFFBEB]',
    text: 'text-[#D97706]',
    border: 'border-[#FDE68A]',
    Icon: Clock,
  },
  COMPLETED: {
    label: 'Hoàn tất',
    bg: 'bg-[#F0FDF4]',
    text: 'text-[#16A34A]',
    border: 'border-[#BBF7D0]',
    Icon: CheckCircle2,
  },
  CANCELLED: {
    label: 'Đã hủy',
    bg: 'bg-[#F1F5F9]',
    text: 'text-[#64748B]',
    border: 'border-[#CBD5E1]',
    Icon: Ban,
  },
};

export const FALL_RISK_LABEL: Record<FallRiskLevel, { label: string; colorClass: string }> = {
  HIGH: { label: 'Cao', colorClass: 'text-[#DC2626]' },
  MEDIUM: { label: 'Trung bình', colorClass: 'text-[#D97706]' },
  LOW: { label: 'Thấp', colorClass: 'text-[#16A34A]' },
};

export const AUDIT_ACTION_LABEL: Record<AuditAction, string> = {
  INCIDENT_CREATED: 'Tạo sự cố mới',
  STAGE2_UPDATED: 'Cập nhật bề mặt Stage 2',
  MUTED_ALERT: 'Tắt âm báo (không xác nhận)',
  UNMUTED_ALERT: 'Bật lại âm báo',
  ACKNOWLEDGED: 'Điều dưỡng tiếp nhận',
  MARKED_FALSE_ALARM: 'Đánh dấu báo nhầm',
  CONFIRMED_FALL: 'Xác nhận ngã thực tế',
  ESCALATED_TO_DOCTOR: 'Chuyển Bác sĩ',
  DOCTOR_ORDER_ADDED: 'Bác sĩ gửi y lệnh',
  ORDER_UPDATED: 'Cập nhật y lệnh',
  ORDER_CANCELLED: 'Hủy y lệnh',
  ORDER_COMPLETED: 'Hoàn tất y lệnh',
  RESOLVED: 'Đóng sự cố',
  NOTE_UPDATED: 'Cập nhật ghi chú',
};
