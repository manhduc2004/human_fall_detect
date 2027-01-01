import type { ChangeEvent, RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Film, PauseCircle, RefreshCw, RotateCcw, ShieldAlert, Upload, Video, VideoOff } from 'lucide-react';
import { useTelecare } from '../context/TelecareContext';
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
  const { videoPaused, videoStopReason, setVideoStatus, addToast } = useTelecare();
  const [mjpegActive, setMjpegActive] = useState(false);
  const [sourceType, setSourceType] = useState<'camera' | 'video' | null>(null);
  const [activeVideoName, setActiveVideoName] = useState<string | null>(null);
  const [streamNonce, setStreamNonce] = useState(0);

  const [consentOpen, setConsentOpen] = useState(false);
  const [camBusy, setCamBusy] = useState(false);
  const [cameraErr, setCameraErr] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const mjpegBase = buildMediaUrl('/api/camera/stream');
  const mjpegUrl = mjpegBase
    ? `${mjpegBase}${mjpegBase.includes('?') ? '&' : '?'}t=${streamNonce}`
    : null;

  const [clockText, setClockText] = useState(() => formatVNTime(new Date().toISOString()));

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatVNTime(new Date().toISOString())), 1000);
    return () => window.clearInterval(id);
  }, []);

  const triggerVideoUpload = () => {
    setCameraErr('');
    fileInputRef.current?.click();
  };

  const handleVideoFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow selecting the same file again
    if (!file) return;

    setCamBusy(true);
    setCameraErr('');
    try {
      const res = await apiClient.uploadNurseTestVideo(file);
      setSourceType('video');
      setActiveVideoName(res.video_name || file.name);
      setVideoStatus(false, null);
      setStreamNonce((n) => n + 1);
      setMjpegActive(true);
    } catch (err) {
      setCameraErr(
        err instanceof Error
          ? err.message
          : 'Không thể tải video kiểm thử lên backend.',
      );
    } finally {
      setCamBusy(false);
    }
  };

  const handleGrantCameraConsent = async () => {
    setConsentOpen(false);
    setCamBusy(true);
    setCameraErr('');
    try {
      await apiClient.startNurseCamera();
      setSourceType('camera');
      setActiveVideoName(null);
      setVideoStatus(false, null);
      setStreamNonce((n) => n + 1);
      setMjpegActive(true);
    } catch {
      setCameraErr(
        'Không thể bật camera backend — vui lòng kiểm tra quyền Điều dưỡng hoặc kết nối server.',
      );
    } finally {
      setCamBusy(false);
    }
  };

  const handleReplayVideo = async () => {
    setCamBusy(true);
    setCameraErr('');
    try {
      const res = await apiClient.replayNurseTestVideo();
      setSourceType('video');
      if (res.video_name) setActiveVideoName(res.video_name);
      setVideoStatus(false, null);
      setStreamNonce((n) => n + 1);
      setMjpegActive(true);
      addToast('Đã bắt đầu phát lại video kiểm thử từ đầu.', 'info');
    } catch (err) {
      setCameraErr(
        err instanceof Error ? err.message : 'Không thể phát lại video kiểm thử.',
      );
    } finally {
      setCamBusy(false);
    }
  };

  const handleStopBackendStream = async () => {
    setCamBusy(true);
    setCameraErr('');
    setMjpegActive(false);
    setSourceType(null);
    setActiveVideoName(null);
    setVideoStatus(false, null);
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
        if (!active) return;
        setVideoStatus(Boolean(res.video_paused), res.video_stop_reason ?? null);
        if (res.capture_enabled && res.ai_mode === 'live') {
          setSourceType(res.source_type || 'camera');
          setActiveVideoName(res.video_name || null);
          setStreamNonce((n) => n + 1);
          setMjpegActive(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [setVideoStatus]);

  const isOffline = camera.status === 'OFFLINE';
  const isReconnecting = camera.status === 'RECONNECTING';

  return (
    <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
      {/* Hidden local video file picker (files are never stored permanently in the repo) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp4,.avi,.mov,.mkv,.webm,video/*"
        className="hidden"
        onChange={(e) => void handleVideoFileSelected(e)}
      />

      {/* Frame top bar */}
      <div className="px-4 py-2.5 bg-[#0F172A] text-white flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
          {sourceType === 'video' ? (
            <Film className="w-4 h-4 text-amber-400" />
          ) : (
            <Video className="w-4 h-4 text-sky-400" />
          )}
          <span>CAMERA LIVE · {camera.camera_code}</span>
          {mjpegActive && sourceType === 'camera' && (
            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[11px] font-medium">
              AI trực tiếp (RF+Gate)
            </span>
          )}
          {mjpegActive && sourceType === 'video' && (
            <span
              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                videoPaused
                  ? 'bg-red-500/20 text-red-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {videoPaused
                ? videoStopReason === 'DETECTED'
                  ? `Đã dừng (phát hiện ngã) · ${activeVideoName}`
                  : `Đã hết video · ${activeVideoName}`
                : `Video kiểm thử · ${activeVideoName}`}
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
              <div className="text-xs text-slate-400 max-w-md">
                Chọn <strong>Bật camera AI (cấp quyền)</strong> để mở camera thật hoặc{' '}
                <strong>Chọn video kiểm thử</strong> từ máy tính của bạn (chạy qua RF +
                InactivityGate + Florence-2, tự xóa file tạm khi dừng).
              </div>
            </div>
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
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
              <button
                type="button"
                disabled={camBusy}
                onClick={triggerVideoUpload}
                className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{camBusy ? 'Đang nạp video...' : 'Chọn video kiểm thử'}</span>
              </button>
            </div>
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
              . Bạn có thể cấp quyền bật camera hoặc chọn file video từ máy để chạy thử AI.
            </div>
            <div className="mt-2 flex items-center justify-center gap-2.5 flex-wrap">
              <button
                type="button"
                disabled={camBusy}
                onClick={() => {
                  setCameraErr('');
                  setConsentOpen(true);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Video className="w-3.5 h-3.5" />
                <span>Bật camera AI (cấp quyền)</span>
              </button>
              <button
                type="button"
                disabled={camBusy}
                onClick={triggerVideoUpload}
                className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{camBusy ? 'Đang nạp video...' : 'Chọn video kiểm thử'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Paused video status strip placed OUTSIDE the video so it never covers the person */}
      {mjpegActive && sourceType === 'video' && videoPaused && !isOffline && (
        <div
          className={`px-4 py-2.5 border-t flex items-center justify-between gap-3 flex-wrap ${
            videoStopReason === 'DETECTED'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
              : 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
          }`}
        >
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
            <PauseCircle className="w-4 h-4 shrink-0" />
            <span>
              {videoStopReason === 'DETECTED'
                ? 'Đã phát hiện ngã — đã dừng video demo (bấm Bắt đầu lại để chạy tiếp).'
                : 'Video đã chạy hết 1 lượt (bấm Bắt đầu lại để phát lại từ đầu).'}
            </span>
          </div>
          <button
            type="button"
            disabled={camBusy}
            onClick={() => void handleReplayVideo()}
            className="px-3 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{camBusy ? 'Đang khởi động...' : 'Bắt đầu lại'}</span>
          </button>
        </div>
      )}

      {/* Bottom caption bar */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-[#DCE4EC] flex items-center justify-between gap-2 flex-wrap text-xs text-[#475569]">
        <div className="flex items-center gap-2">
          <span className="font-medium">
            {sourceType === 'video'
              ? `Đang chạy video tạm: ${activeVideoName} (tự xóa khi dừng)`
              : 'Luồng camera trực tiếp (RF + InactivityGate + Florence-2)'}
          </span>
          {cameraErr && <span className="text-[#D97706] font-medium">· {cameraErr}</span>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="tabular-nums">
            Cập nhật cuối:{' '}
            <strong className="text-[#0F172A]">{formatVNTime(camera.last_heartbeat_at)}</strong>
          </span>
          <button
            type="button"
            disabled={camBusy}
            onClick={() => {
              setCameraErr('');
              if (mjpegActive && sourceType === 'camera') {
                void handleStopBackendStream();
              } else {
                setConsentOpen(true);
              }
            }}
            className={`px-2.5 py-1 rounded-md border font-medium transition disabled:opacity-50 ${
              mjpegActive && sourceType === 'camera'
                ? 'border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626]'
                : 'border-[#0E7490] bg-[#ECFEFF] hover:bg-cyan-100 text-[#0E7490]'
            }`}
          >
            {mjpegActive && sourceType === 'camera' ? 'Tắt camera AI' : 'Bật camera AI (cấp quyền)'}
          </button>
          <button
            type="button"
            disabled={camBusy}
            onClick={triggerVideoUpload}
            className="px-2.5 py-1 rounded-md border border-[#FDE68A] bg-[#FFFBEB] hover:bg-amber-100 text-[#B45309] font-medium transition disabled:opacity-50 inline-flex items-center gap-1"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{camBusy ? 'Đang nạp...' : 'Chọn video kiểm thử'}</span>
          </button>
          {mjpegActive && sourceType === 'video' && (
            <>
              {!videoPaused && (
                <button
                  type="button"
                  disabled={camBusy}
                  onClick={() => void handleReplayVideo()}
                  className="px-2.5 py-1 rounded-md border border-[#0E7490] bg-[#ECFEFF] hover:bg-cyan-100 text-[#0E7490] font-medium transition disabled:opacity-50 inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Bắt đầu lại</span>
                </button>
              )}
              <button
                type="button"
                disabled={camBusy}
                onClick={() => void handleStopBackendStream()}
                className="px-2.5 py-1 rounded-md border border-[#FECACA] bg-[#FEF2F2] hover:bg-red-100 text-[#DC2626] font-medium transition disabled:opacity-50"
              >
                Dừng video
              </button>
            </>
          )}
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
              tiếp và chạy AI hỗ trợ phát hiện té ngã (RF + InactivityGate + Florence-2).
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
