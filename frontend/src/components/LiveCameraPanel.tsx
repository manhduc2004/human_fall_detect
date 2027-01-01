import type { RefObject } from 'react';
import { useEffect, useState } from 'react';
import { RefreshCw, ShieldAlert, Video, VideoOff } from 'lucide-react';
import { apiClient, buildMediaUrl } from '../services/apiClient';
import type { PoseMode, PublicCamera, Stage1Status } from '../types/telecare';
import { formatStreamOffset, formatVNDateTime, formatVNTime } from '../utils/format';

interface LiveCameraPanelProps {
  camera: PublicCamera;
  stage1Status: Stage1Status;
  poseMode: PoseMode;
  streamSeconds: number;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onToggleOffline: () => void;
}

export function LiveCameraPanel({
  camera,
  streamSeconds,
  onToggleOffline: _onToggleOffline,
}: LiveCameraPanelProps) {
  void _onToggleOffline;
  const [mjpegActive, setMjpegActive] = useState(false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [camBusy, setCamBusy] = useState(false);
  const [cameraErr, setCameraErr] = useState('');
  const mjpegUrl = buildMediaUrl('/api/camera/stream');
  const [clockText, setClockText] = useState(() => formatVNTime(new Date().toISOString()));

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatVNTime(new Date().toISOString())), 1000);
    return () => window.clearInterval(id);
  }, []);

  const handleGrantCameraConsent = async () => {
    setConsentOpen(false);
    setCamBusy(true);
    setCameraErr('');
    try {
      await apiClient.startNurseCamera();
      setMjpegActive(true);
    } catch {
      setCameraErr(
        'Không thể bật camera backend — vui lòng kiểm tra quyền Điều dưỡng hoặc kết nối server.',
      );
    } finally {
      setCamBusy(false);
    }
  };

  const handleStopBackendCamera = async () => {
    setCamBusy(true);
    setCameraErr('');
    setMjpegActive(false);
    try {
      await apiClient.stopNurseCamera();
    } catch {
      // ignore stop error on UI toggle
    } finally {
      setCamBusy(false);
    }
  };

  useEffect(() => {
    let active = true;
    apiClient
      .getCameraCaptureStatus()
      .then((res) => {
        if (active && res.capture_enabled && res.ai_mode === 'live') {
          setMjpegActive(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const isOffline = camera.status === 'OFFLINE';
  const isReconnecting = camera.status === 'RECONNECTING';

  return (
    <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
      {/* Frame top bar */}
      <div className="px-4 py-2.5 bg-[#0F172A] text-white flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
          <Video className="w-4 h-4 text-sky-400" />
          <span>CAMERA LIVE · {camera.camera_code}</span>
          {mjpegActive && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[11px] font-medium">
              AI trực tiếp
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs tabular-nums text-slate-300">
          <span>Stream {formatStreamOffset(streamSeconds)}</span>
          <span className="font-semibold text-white">{clockText}</span>
        </div>
      </div>

      {/* Video viewport */}
      <div className="relative aspect-video bg-[#0F172A] w-full overflow-hidden">
        {mjpegActive && mjpegUrl && (
          <img
            src={mjpegUrl}
            alt={`Luồng trực tiếp ${camera.camera_code}`}
            onError={() => {
              setMjpegActive(false);
              setCameraErr('Backend chưa phát luồng MJPEG (kiểm tra AI_MODE=live).');
            }}
            className={`w-full h-full object-cover block ${isReconnecting ? 'opacity-45 blur-[1px]' : ''}`}
          />
        )}

        {!mjpegActive && !isOffline && !isReconnecting && (
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-6 gap-3 text-slate-300">
            <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center">
              <VideoOff className="w-6 h-6 text-slate-400" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-semibold text-white">
                Camera chưa được bật ({camera.camera_code})
              </div>
              <div className="text-xs text-slate-400 max-w-sm">
                Bấm <strong>Bật camera AI (cấp quyền)</strong> để mở luồng trực tiếp và chạy AI hỗ
                trợ phát hiện té ngã.
              </div>
            </div>
            <button
              type="button"
              disabled={camBusy}
              onClick={() => {
                setCameraErr('');
                setConsentOpen(true);
              }}
              className="px-4 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Bật camera AI (cấp quyền)</span>
            </button>
          </div>
        )}

        {isReconnecting && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-900/35 pointer-events-none">
            <div className="px-4 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] font-semibold text-sm flex items-center gap-2 shadow">
              <RefreshCw className="w-4 h-4 animate-spin" />
              <span>
                Đang kết nối lại camera… (cập nhật cuối: {formatVNTime(camera.last_heartbeat_at)})
              </span>
            </div>
          </div>
        )}

        {isOffline && (
          <div className="absolute inset-0 bg-slate-950/92 text-white flex flex-col items-center justify-center text-center px-6 gap-2.5">
            <VideoOff className="w-10 h-10 text-red-400" />
            <div className="text-base font-bold text-red-300">
              Camera chưa kết nối hoặc đang tắt ({camera.camera_code})
            </div>
            <div className="text-xs text-slate-300 max-w-md">
              Cập nhật cuối:{' '}
              <span className="tabular-nums font-semibold text-white">
                {formatVNDateTime(camera.last_heartbeat_at)}
              </span>
              . Vui lòng cấp quyền bật camera hoặc kiểm tra trực tiếp tại Phòng 01 · Giường 01.
            </div>
            <button
              type="button"
              onClick={() => {
                setCameraErr('');
                setConsentOpen(true);
              }}
              className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Bật camera AI (cấp quyền)</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom caption bar */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-[#DCE4EC] flex items-center justify-between gap-2 flex-wrap text-xs text-[#475569]">
        <div className="flex items-center gap-2">
          <span className="font-medium">Luồng camera trực tiếp (không bị che)</span>
          {cameraErr && <span className="text-[#D97706] font-medium">· {cameraErr}</span>}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="tabular-nums">
            Cập nhật cuối:{' '}
            <strong className="text-[#0F172A]">{formatVNTime(camera.last_heartbeat_at)}</strong>
          </span>
          <button
            type="button"
            disabled={camBusy}
            onClick={() => {
              setCameraErr('');
              if (mjpegActive) {
                void handleStopBackendCamera();
              } else {
                setConsentOpen(true);
              }
            }}
            className={`px-2.5 py-1 rounded-md border font-medium transition disabled:opacity-50 ${
              mjpegActive
                ? 'border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626]'
                : 'border-[#0E7490] bg-[#ECFEFF] hover:bg-cyan-100 text-[#0E7490]'
            }`}
          >
            {mjpegActive ? 'Tắt camera AI' : 'Bật camera AI (cấp quyền)'}
          </button>
        </div>
      </div>

      {/* Explicit User Consent Modal before activating backend webcam/RTSP */}
      {consentOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
          onClick={() => setConsentOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE4EC] shadow-xl max-w-md w-full p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#ECFEFF] text-[#0E7490] flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-[#0F172A]">
                Yêu cầu cấp quyền bật camera
              </h3>
            </div>
            <p className="text-sm text-[#475569] leading-relaxed">
              Hệ thống cần sự cho phép của bạn trước khi mở camera{' '}
              <strong className="text-[#0F172A]">{camera.camera_code}</strong> để truyền luồng trực
              tiếp và chạy AI hỗ trợ phát hiện té ngã.
            </p>
            <p className="text-xs text-[#64748B] bg-slate-50 border border-[#DCE4EC] rounded-lg px-3 py-2">
              Bạn có thể bấm <strong>Tắt camera AI</strong> bất cứ lúc nào để ngắt luồng và tắt đèn
              webcam ngay lập tức.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConsentOpen(false)}
                className="px-3.5 py-2 rounded-lg border border-[#DCE4EC] text-xs font-semibold text-[#475569] hover:bg-slate-50"
              >
                Không cho phép
              </button>
              <button
                type="button"
                onClick={() => void handleGrantCameraConsent()}
                className="px-3.5 py-2 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-xs font-semibold transition"
              >
                Cho phép &amp; Bật camera
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
