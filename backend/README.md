# AAL Telecare — Stage 3 MVP Backend (FastAPI + PostgreSQL + AI Stage 1–2)

Backend Python + FastAPI cho hệ thống **AAL Telecare — Stage 3 MVP** (1 phòng `ROOM-01`, 1 giường `BED-01`, 1 bệnh nhân `PT-001`, 1 camera trực tiếp `CAM-P01-G01`, 2 vai trò `NURSE` & `DOCTOR`).

## 1. Cấu trúc thư mục
- `app/main.py`: FastAPI app, CORS, `lifespan`, routers & WebSocket `/ws/alerts`.
- `app/core/`: `config.py` (`pydantic-settings`), `security.py` (`PyJWT` + `pwdlib[argon2]` + RBAC), `ws_manager.py`.
- `app/db/`: `enums.py` (13 PostgreSQL Enum `create_type=False`), `models.py` (11 bảng), `seed.py` (seed idempotent).
- `app/schemas/`: Pydantic v2 DTO (tuyệt đối không trả `password_hash`, `stream_url_ref`, `roi_config`, `raw_payload`, `event_code`, `event_key`, `model_version_info`).
- `app/routers/`: `auth.py`, `nurse.py`, `doctor.py`, `media.py`, `ws.py`.
- `app/services/`: `incident_service.py`, `order_service.py`, `audit_service.py`, `camera_service.py`.
- `app/workers/`: `camera_worker.py` (thread riêng + latest-frame-only), `stage2_queue.py` (queue `maxsize=2`).
- `app/ai/`: `stage1.py` (YOLOv8n-Pose + KinematicTrigger), `stage2.py` (Florence-2-base Full FT FP16), `triage.py`, `mock_provider.py`.

## 2. Cài đặt trên Windows PowerShell

```powershell
cd e:\Code\fall_human_detected\backend

# Tạo & kích hoạt virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# Cài dependencies backend
pip install -r requirements-backend.txt
```

### Cấu hình `.env`
Sao chép `.env.example` thành `.env` và điền thông tin PostgreSQL + JWT secret:
```powershell
Copy-Item .env.example .env
```
Các biến quan trọng trong `.env`:
- `DATABASE_URL=postgresql+psycopg://postgres:<MAT_KHAU>@localhost:5432/telecare`
- `JWT_SECRET_KEY=<chuoi-ngau-nhien-it-nhat-32-ky-tu>`
- `AI_MODE=mock` (mặc định dev không cần GPU/camera) hoặc `AI_MODE=live`
- `CAM_P01_G01_STREAM_URL=0` (webcam index) hoặc `rtsp://user:pass@ip:554/...`
- `CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`

## 3. Khởi tạo Alembic baseline & Seed dữ liệu demo (trên DB `telecare`)

```powershell
# Đánh dấu baseline (KHÔNG tạo lại bảng đã có)
alembic stamp head

# Seed dữ liệu demo idempotent (dd.thao, bs.minh, dd.khoa, ROOM-01, BED-01, CAM-P01-G01, PT-001)
python -m app.db.seed
```

Tài khoản demo mặc định (mật khẩu `SEED_DEFAULT_PASSWORD=demo123`):
- `dd.thao` (`NURSE`, đang hoạt động)
- `bs.minh` (`DOCTOR`, máy lẻ `104`, đang hoạt động)
- `dd.khoa` (`NURSE`, `is_active = false` để kiểm thử chặn đăng nhập)

## 4. Chạy server FastAPI

Luôn chạy **`--workers 1`** để giữ kết nối WebSocket in-memory và chỉ nạp model AI 1 lần lên VRAM:

```powershell
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
```

Kiểm tra nhanh:
- Health: `http://localhost:8000/health`
- Swagger docs: `http://localhost:8000/docs`

## 5. Chuyển sang `AI_MODE=live` (GPU CUDA + Camera thật)

1. Kiểm tra GPU & CUDA:
   ```powershell
   nvidia-smi
   ```
2. Đảm bảo gói `model_artifacts/fall_e2e_fullft/` đã giải nén đủ (`yolov8n-pose.pt`, `models/model_rf_full.pkl`, `models/florence2_base_pretrained/`, `models/florence2_fullft/best_model/`).
3. Cài các thư viện AI đúng phiên bản trong `requirements-ai.txt` (không tự nâng `transformers`, `peft`, `scikit-learn`, `joblib`):
   ```powershell
   pip install torch==2.10.0+cu128 torchvision==0.25.0+cu128 --index-url https://download.pytorch.org/whl/cu128
   pip install -r requirements-ai.txt
   ```
4. Đổi trong `.env`:
   ```env
   AI_MODE=live
   CAM_P01_G01_STREAM_URL=0
   ```

## 6. Chạy kiểm thử nghiệm thu (`pytest`) & Dọn dữ liệu demo

Test chạy trên DB SQLite cô lập hoàn toàn, **không** đụng tới dữ liệu trong PostgreSQL `telecare`:

```powershell
pytest -q
```

Dọn sạch sự cố, y lệnh, log & ảnh snapshot trước buổi demo (giữ nguyên tài khoản, phòng, giường, camera, bệnh nhân):

```powershell
python -m app.db.reset_demo
```
