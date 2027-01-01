import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, Video, VideoOff } from 'lucide-react';
import { STAGE1_BADGE } from '../constants/status';
import { buildMediaUrl } from '../services/apiClient';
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

type Point = [number, number];

export function LiveCameraPanel({
  camera,
  stage1Status,
  poseMode,
  streamSeconds,
  canvasRef,
  onToggleOffline,
}: LiveCameraPanelProps) {
  const [webcamActive, setWebcamActive] = useState(false);
  const [mjpegActive, setMjpegActive] = useState(false);
  const [webcamErr, setWebcamErr] = useState('');
  const mjpegUrl = buildMediaUrl('/api/camera/stream');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallProgressRef = useRef(0);
  const [clockText, setClockText] = useState(() => formatVNTime(new Date().toISOString()));

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatVNTime(new Date().toISOString())), 1000);
    return () => window.clearInterval(id);
  }, []);

  const stopWebcam = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setWebcamActive(false);
  }, []);

  useEffect(() => () => stopWebcam(), [stopWebcam]);

  const toggleWebcam = async () => {
    setWebcamErr('');
    if (webcamActive) {
      stopWebcam();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setWebcamErr('Trình duyệt không hỗ trợ webcam — giữ chế độ mô phỏng Canvas.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = s;
      setWebcamActive(true);
      if (videoRef.current) videoRef.current.srcObject = s;
    } catch {
      setWebcamErr('Không có quyền truy cập webcam — giữ chế độ Privacy Pose View.');
      setWebcamActive(false);
    }
  };

  useEffect(() => {
    if (webcamActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [webcamActive]);

  // 2D Privacy Pose Canvas animation loop
  useEffect(() => {
    let rafId: number;
    const draw = (ts: number) => {
      const canvas = canvasRef.current;
      if (canvas && !webcamActive) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          // Dark privacy backdrop
          const grad = ctx.createLinearGradient(0, 0, 0, h);
          grad.addColorStop(0, '#0F172A');
          grad.addColorStop(1, '#1E293B');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          // Perspective tile floor
          const floorY = h * 0.56;
          ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
          ctx.fillRect(0, floorY, w, h - floorY);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 1;
          for (let x = -120; x <= w + 120; x += 64) {
            ctx.beginPath();
            ctx.moveTo(w / 2 + (x - w / 2) * 0.55, floorY);
            ctx.lineTo(x, h);
            ctx.stroke();
          }
          for (let y = floorY; y <= h; y += 34) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
          }

          // Bed region (BED-01)
          ctx.fillStyle = 'rgba(14, 116, 144, 0.22)';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
          ctx.lineWidth = 2;
          ctx.fillRect(56, h * 0.34, 232, 130);
          ctx.strokeRect(56, h * 0.34, 232, 130);
          ctx.fillStyle = 'rgba(224, 242, 254, 0.2)';
          ctx.fillRect(68, h * 0.38, 52, 46);
          ctx.fillRect(132, h * 0.38, 144, 96);
          ctx.fillStyle = '#BAE6FD';
          ctx.font = '600 13px Inter, system-ui, sans-serif';
          ctx.fillText('BED-01 · Vùng giường', 68, h * 0.34 - 8);

          const poseColor =
            stage1Status === 'FALL_CONFIRMED'
              ? '#EF4444'
              : stage1Status === 'RF_CANDIDATE' || stage1Status === 'VERIFYING'
                ? '#F59E0B'
                : stage1Status === 'TIMEOUT' || stage1Status === 'MODEL_UNAVAILABLE'
                  ? '#A78BFA'
                  : '#22C55E';

          const t = ts / 1000;
          let pts: Record<string, Point>;
          if (poseMode === 'FALL') {
            fallProgressRef.current = Math.min(1, fallProgressRef.current + 0.045);
            const p = fallProgressRef.current;
            const angle = p * (Math.PI / 2.08);
            const px = w * 0.56;
            const py = h * 0.82;
            const rot = (dx: number, dy: number): Point => [
              px + dx * Math.cos(angle) - dy * Math.sin(angle),
              py + dx * Math.sin(angle) + dy * Math.cos(angle),
            ];
            pts = {
              head: rot(0, -138),
              neck: rot(0, -110),
              shL: rot(-22, -104),
              shR: rot(22, -104),
              elL: rot(-34, -72),
              elR: rot(36, -70),
              hip: rot(0, -58),
              knL: rot(-14, -30),
              knR: rot(14, -30),
              anL: rot(-16, 0),
              anR: rot(16, 0),
            };
          } else if (poseMode === 'ADL') {
            fallProgressRef.current = 0;
            const bend = (Math.sin(t * 2.2) * 0.5 + 0.5) * 44;
            const cx = w * 0.58;
            const footY = h * 0.82;
            pts = {
              head: [cx + bend * 0.65, footY - 134 + bend],
              neck: [cx + bend * 0.45, footY - 108 + bend * 0.82],
              shL: [cx - 20 + bend * 0.4, footY - 102 + bend * 0.8],
              shR: [cx + 20 + bend * 0.4, footY - 102 + bend * 0.8],
              elL: [cx - 22 + bend * 0.6, footY - 68 + bend * 0.9],
              elR: [cx + 28 + bend * 0.75, footY - 66 + bend * 0.95],
              hip: [cx, footY - 58 + bend * 0.25],
              knL: [cx - 14, footY - 29],
              knR: [cx + 14, footY - 29],
              anL: [cx - 16, footY],
              anR: [cx + 16, footY],
            };
          } else {
            fallProgressRef.current = 0;
            const sway = Math.sin(t * 1.1) * 34;
            const bob = Math.abs(Math.sin(t * 2.2)) * 4;
            const cx = w * 0.58 + sway;
            const footY = h * 0.82;
            pts = {
              head: [cx, footY - 138 - bob],
              neck: [cx, footY - 110 - bob],
              shL: [cx - 20, footY - 104 - bob],
              shR: [cx + 20, footY - 104 - bob],
              elL: [cx - 28 + Math.sin(t * 2.2) * 8, footY - 72 - bob],
              elR: [cx + 28 - Math.sin(t * 2.2) * 8, footY - 72 - bob],
              hip: [cx, footY - 58 - bob],
              knL: [cx - 13 + Math.sin(t * 2.2) * 9, footY - 29],
              knR: [cx + 13 - Math.sin(t * 2.2) * 9, footY - 29],
              anL: [cx - 15 + Math.sin(t * 2.2) * 11, footY],
              anR: [cx + 15 - Math.sin(t * 2.2) * 11, footY],
            };
          }

          const all = Object.values(pts);
          const minX = Math.min(...all.map((p) => p[0])) - 22;
          const maxX = Math.max(...all.map((p) => p[0])) + 22;
          const minY = Math.min(...all.map((p) => p[1])) - 22;
          const maxY = Math.max(...all.map((p) => p[1])) + 14;

          ctx.strokeStyle = poseColor;
          ctx.lineWidth = 2.5;
          ctx.setLineDash(
            stage1Status === 'RF_CANDIDATE' || stage1Status === 'VERIFYING' ? [7, 5] : [],
          );
          ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
          ctx.setLineDash([]);

          const sMeta = STAGE1_BADGE[stage1Status] || STAGE1_BADGE.NORMAL;
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          const lblW = ctx.measureText(sMeta.label).width + 16;
          ctx.fillStyle = poseColor;
          ctx.fillRect(minX, Math.max(8, minY - 24), lblW, 22);
          ctx.fillStyle = '#FFFFFF';
          ctx.fillText(sMeta.label, minX + 8, Math.max(23, minY - 9));

          const bones: [string, string][] = [
            ['head', 'neck'],
            ['neck', 'shL'],
            ['neck', 'shR'],
            ['shL', 'elL'],
            ['shR', 'elR'],
            ['neck', 'hip'],
            ['hip', 'knL'],
            ['hip', 'knR'],
            ['knL', 'anL'],
            ['knR', 'anR'],
          ];
          ctx.strokeStyle = poseColor;
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          bones.forEach(([a, b]) => {
            ctx.beginPath();
            ctx.moveTo(pts[a][0], pts[a][1]);
            ctx.lineTo(pts[b][0], pts[b][1]);
            ctx.stroke();
          });
          all.forEach(([x, y], idx) => {
            ctx.beginPath();
            ctx.arc(x, y, idx === 0 ? 14 : 5, 0, Math.PI * 2);
            ctx.fillStyle = idx === 0 ? '#FFFFFF' : poseColor;
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = poseColor;
            ctx.stroke();
          });
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [stage1Status, poseMode, webcamActive, canvasRef]);

  const isOffline = camera.status === 'OFFLINE';
  const isReconnecting = camera.status === 'RECONNECTING';

  return (
    <div className="bg-white border border-[#DCE4EC] rounded-2xl overflow-hidden shadow-sm">
      {/* Frame top bar */}
      <div className="px-4 py-2.5 bg-[#0F172A] text-white flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold">
          <Video className="w-4 h-4 text-sky-400" />
          <span>CAMERA LIVE · {camera.camera_code}</span>
          {webcamActive && (
            <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[11px] font-medium">
              Webcam demo
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-xs tabular-nums text-slate-300">
          <span>Stream {formatStreamOffset(streamSeconds)}</span>
          <span className="font-semibold text-white">{clockText}</span>
        </div>
      </div>

      {/* Video canvas viewport — NEVER obstructed by alert panel */}
      <div className="relative aspect-video bg-[#0F172A] w-full overflow-hidden">
        {mjpegActive && mjpegUrl && (
          <img
            src={mjpegUrl}
            alt={`Luồng trực tiếp ${camera.camera_code}`}
            onError={() => {
              setMjpegActive(false);
              setWebcamErr('Backend chưa phát luồng MJPEG (AI_MODE=mock) — chuyển về Privacy Pose View.');
            }}
            className={`w-full h-full object-cover block ${isReconnecting ? 'opacity-45 blur-[1px]' : ''}`}
          />
        )}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${webcamActive && !mjpegActive ? 'block' : 'hidden'} ${isReconnecting ? 'opacity-45 blur-[1px]' : ''}`}
        />
        <canvas
          ref={canvasRef}
          width={800}
          height={450}
          className={`w-full h-full block ${webcamActive || mjpegActive ? 'hidden' : ''} ${isReconnecting ? 'opacity-45 blur-[1px]' : ''}`}
        />

        {webcamActive && !mjpegActive && (
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-slate-900/75 text-slate-100 text-[11px] font-medium border border-white/15">
            Webcam trình duyệt (không chạy AI — bật AI_MODE=live &amp; chọn Luồng MJPEG Backend để xem khung YOLO Pose)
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
              Mất kết nối camera ({camera.camera_code})
            </div>
            <div className="text-xs text-slate-300 max-w-md">
              Thời điểm mất tín hiệu:{' '}
              <span className="tabular-nums font-semibold text-white">
                {formatVNDateTime(camera.last_heartbeat_at)}
              </span>
              . Vui lòng kiểm tra trực tiếp người bệnh tại Phòng 01 · Giường 01.
            </div>
            <button
              type="button"
              onClick={onToggleOffline}
              className="mt-2 px-3.5 py-1.5 rounded-lg bg-[#0E7490] hover:bg-[#0c637a] text-white text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử kết nối lại</span>
            </button>
          </div>
        )}
      </div>

      {/* Bottom caption bar */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-[#DCE4EC] flex items-center justify-between gap-2 flex-wrap text-xs text-[#475569]">
        <div className="flex items-center gap-2">
          <span className="font-medium">Privacy Pose View / luồng trực tiếp (không bị che)</span>
          {webcamErr && <span className="text-[#D97706] font-medium">· {webcamErr}</span>}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="tabular-nums">
            Cập nhật cuối:{' '}
            <strong className="text-[#0F172A]">{formatVNTime(camera.last_heartbeat_at)}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              setWebcamErr('');
              setMjpegActive((v) => !v);
            }}
            className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-[#0F172A] font-medium transition"
          >
            {mjpegActive ? 'Dùng Pose View' : 'Luồng MJPEG Backend'}
          </button>
          <button
            type="button"
            onClick={toggleWebcam}
            className="px-2.5 py-1 rounded-md border border-[#DCE4EC] bg-white hover:bg-slate-100 text-[#0F172A] font-medium transition"
          >
            {webcamActive ? 'Tắt webcam demo' : 'Bật webcam demo'}
          </button>
        </div>
      </div>
    </div>
  );
}
