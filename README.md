# AAL Telecare — Stage 3 MVP

Hệ thống giám sát té ngã bằng camera trực tiếp (1 phòng `ROOM-01`, 1 giường `BED-01`, 1 bệnh nhân `PT-001`, 1 camera `CAM-P01-G01`, 2 vai trò **Điều dưỡng (`NURSE`)** và **Bác sĩ (`DOCTOR`)**).

> **Lưu ý y khoa:** AI (YOLOv8n-Pose + Random Forest Stage 1 & Florence-2-base Full FT Stage 2) chỉ hỗ trợ phát hiện và cảnh báo; không chẩn đoán chấn thương hay ra y lệnh.

---

## 1. Cấu trúc dự án

```text
fall_human_detected/
├── backend/                     # FastAPI + SQLAlchemy 2.0 + Alembic + WebSocket + AI Stage 1–2
│   ├── app/                     # Routers, services, workers, AI adapters, DB models/seed
│   ├── alembic/                 # Baseline migration
│   ├── tests/                   # 9 kịch bản kiểm thử nghiệm thu (pytest)
│   ├── model_artifacts/         # [gitignore] Trọng số fall_e2e_fullft/
│   ├── storage/                 # [gitignore] Ảnh snapshots/ & clips/
│   ├── Dockerfile               # Image backend (mặc định CPU/mock; tùy chọn WITH_AI=true)
│   ├── requirements-backend.txt # Gói web nhẹ
│   └── requirements-ai.txt      # Gói PyTorch/CUDA/YOLO/Florence-2 (AI_MODE=live)
├── frontend/                    # React + TypeScript + TailwindCSS + React Router
│   ├── src/                     # Components, pages, context, apiClient
│   ├── Dockerfile               # Multi-stage build dist/ -> Nginx
│   └── nginx.conf               # SPA fallback + reverse proxy /api/, /ws/, /health
├── docker/db/init/              # SQL khởi tạo cho container PostgreSQL
│   ├── 01_schema.sql            # 13 Enum, 11 bảng, index, CHECK constraint, trigger
│   └── 02_enum_sync.sql         # Đồng bộ giá trị enum bổ sung khớp ORM
├── .github/workflows/           # Tự động hóa CI/CD (GitHub Actions)
│   ├── ci.yml                   # Kiểm tra tự động khi push / mở PR vào main
│   └── cd.yml                   # Build & đẩy Docker image lên GHCR
├── docker-compose.yml           # Full stack: db (Postgres) + backend + frontend (Nginx)
├── docker-compose.gpu.yml       # Override chạy AI_MODE=live với GPU NVIDIA
├── .env.docker.example          # Mẫu biến môi trường cho Docker Compose
└── README.md                    # Tài liệu hướng dẫn (file này)
```

---

## 2. Cách 1: Chạy trực tiếp trên máy (Windows PowerShell)

Dùng cách này khi phát triển code hằng ngày hoặc chạy trực tiếp webcam laptop (`0`) với GPU RTX 3050.

### Yêu cầu
- Python 3.11+ (`backend/.venv`)
- Node.js 18+ và Yarn (`npm install -g yarn`)
- PostgreSQL local đã tạo sẵn database **`telecare`**
- *(Tùy chọn cho `AI_MODE=live`)* GPU NVIDIA hỗ trợ CUDA + gói model tại `backend/model_artifacts/fall_e2e_fullft/`

### 2.1. Backend (`backend/`)
```powershell
cd e:\Code\fall_human_detected\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-backend.txt

# (Tùy chọn) Cài thư viện AI nếu chạy AI_MODE=live:
# pip install torch==2.10.0+cu128 torchvision==0.25.0+cu128 --index-url https://download.pytorch.org/whl/cu128
# pip install -r requirements-ai.txt

Copy-Item .env.example .env
```
Mở `backend/.env` và cập nhật:
```env
AI_MODE=mock
DATABASE_URL=postgresql+psycopg://postgres:MAT_KHAU_POSTGRES@localhost:5432/telecare
JWT_SECRET_KEY=chuoi_bi_mat_ngau_nhien_it_nhat_32_ky_tu
CAM_P01_G01_STREAM_URL=0
CAMERA_AUTO_START=false
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```
*(Đặt `CAMERA_AUTO_START=false` để webcam chỉ bật khi người dùng bấm cấp quyền trên giao diện.)*

Khởi tạo baseline & seed dữ liệu demo (chỉ cần chạy lần đầu):
```powershell
alembic stamp head
python -m app.db.seed
```

Chạy server (luôn dùng `--workers 1` để giữ WebSocket & chỉ nạp model AI 1 lần):
```powershell
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
```
- Health check: `http://localhost:8000/health`
- Swagger docs: `http://localhost:8000/docs`

### 2.2. Frontend (`frontend/`)
Mở cửa sổ PowerShell thứ 2:
```powershell
cd e:\Code\fall_human_detected\frontend
Copy-Item .env.example .env
yarn install
yarn dev
```
Truy cập: **`http://localhost:5173`**

Các lệnh hữu ích: `yarn build`, `yarn lint` (nếu PowerShell chặn `yarn.ps1`, dùng `yarn.cmd dev`).

---

## 3. Cách 2: Chạy full stack bằng Docker Compose (PostgreSQL + Backend + Frontend)

Container PostgreSQL mới tự nạp `docker/db/init/01_schema.sql` & `02_enum_sync.sql` để tạo đủ 13 Enum + 11 bảng, tách biệt hoàn toàn với PostgreSQL trên Windows (mặc định map ra cổng **`5433`** để tránh đụng cổng `5432`).

### Bước 1: Chuẩn bị môi trường
Mở **Docker Desktop**, tắt `uvicorn` local nếu đang chiếm cổng `8000`, rồi chạy:
```powershell
cd e:\Code\fall_human_detected
Copy-Item .env.docker.example .env.docker
```
Mở `.env.docker` và đổi `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`.

### Bước 2: Build & khởi động 3 container
```powershell
docker compose --env-file .env.docker up -d --build
docker compose --env-file .env.docker ps
```
Chờ thấy `db` (`healthy`), `backend` (`Up`), `frontend` (`Up`).

### Bước 3: Stamp Alembic & Seed dữ liệu demo (lần đầu)
```powershell
docker compose --env-file .env.docker exec backend alembic stamp head
docker compose --env-file .env.docker exec backend python -m app.db.seed
```
Mở trình duyệt tại: **`http://localhost`** (Nginx tự proxy `/api/`, `/ws/alerts`, `/health` về backend).

### Chế độ GPU (`AI_MODE=live` với camera RTSP)
```powershell
docker compose --env-file .env.docker -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```
*(Khuyên dùng URL RTSP hoặc file video thay vì webcam laptop khi chạy Docker trên Windows.)*

### Các lệnh quản lý Docker hay dùng
```powershell
docker compose --env-file .env.docker logs -f backend   # Xem log backend
docker compose --env-file .env.docker down              # Tắt container (giữ volume pgdata)
docker compose --env-file .env.docker down -v           # Tắt và XÓA dữ liệu DB container
```

---

## 4. CI/CD tự động (GitHub Actions)

Dự án đã cấu hình sẵn 2 workflow trong `.github/workflows/`. **CI/CD chạy hoàn toàn trên máy chủ GitHub** mỗi khi bạn đẩy code lên repo (không tốn RAM/GPU máy bạn).

### 4.1. CI — Kiểm tra tự động (`.github/workflows/ci.yml`)
- **Khi nào tự chạy?** Mỗi khi bạn `git push` vào nhánh `main` hoặc mở **Pull Request** vào `main`.
- **Làm những gì?**
  1. **`backend-test`:** cài `requirements-backend.txt` trên Python 3.12 và chạy `pytest -q` (9 kịch bản nghiệm thu).
  2. **`postgres-schema-check`:** dựng container **`postgres:16-alpine` thật**, chạy `01_schema.sql` + `02_enum_sync.sql`, chạy `alembic stamp head` và `python -m app.db.seed` **2 lần** để kiểm tra idempotency.
  3. **`frontend-check`:** chạy `yarn install --frozen-lockfile`, `npx tsc -b`, `yarn lint`, `yarn build`.
  4. **`docker-build`:** chạy sau khi 3 job trên pass — build thử cả `backend/Dockerfile` và `frontend/Dockerfile` để đảm bảo Dockerfile không lỗi.

### 4.2. CD — Đóng gói & xuất bản Docker Image (`.github/workflows/cd.yml`)
- **Khi nào tự chạy?**
  - Khi `git push` lên nhánh `main`
  - Khi bạn đẩy tag phiên bản (ví dụ `git tag v1.0.0 && git push origin v1.0.0`)
  - Hoặc bấm nút **Run workflow** thủ công trong tab **Actions** trên GitHub
- **Làm những gì?** Build và đẩy 2 image lên **GitHub Container Registry (GHCR)**:
  - `ghcr.io/<owner>/human_fall_detect-backend:latest` (và tag theo mã commit 7 ký tự)
  - `ghcr.io/<owner>/human_fall_detect-frontend:latest` (và tag theo mã commit 7 ký tự)

### 4.3. Quy trình kích hoạt & theo dõi CI/CD
```powershell
cd e:\Code\fall_human_detected
git add .
git commit -m "mo ta thay doi"
git push origin main
```
Sau đó mở repo trên GitHub → tab **Actions**:
- **Dấu xanh ✅:** toàn bộ test, kiểm tra schema Postgres, lint/build frontend và build Docker đều pass; image mới đã lên mục **Packages** trên GitHub.
- **Dấu đỏ ❌:** bấm vào job bị lỗi để đọc log chi tiết và sửa trước khi deploy.

> **Lưu ý quyền GHCR (nếu CD báo lỗi `403 permission denied`):** vào GitHub Repo → **Settings → Actions → General → Workflow permissions** → chọn **Read and write permissions** → bấm **Save**.

---

## 5. Tài khoản demo & Luồng sử dụng

Mật khẩu mặc định (đổi qua `SEED_DEFAULT_PASSWORD`): **`demo123`**

| Tài khoản | Vai trò | Trạng thái | Trang mặc định |
|---|---|---|---|
| `dd.thao` | Điều dưỡng (`NURSE`) | Hoạt động | `/nurse/monitor` |
| `bs.minh` | Bác sĩ (`DOCTOR`) | Hoạt động | `/doctor/cases` |
| `dd.khoa` | Điều dưỡng (`NURSE`) | Tạm khóa (`is_active = false`) | Bị chặn đăng nhập (`403`) |

### Luồng thao tác chuẩn
1. **Điều dưỡng (`dd.thao`)** vào `/nurse/monitor`:
   - Bấm **`Bật camera AI (cấp quyền)`** → hộp thoại xác nhận → **`Cho phép & Bật camera`** để backend mở camera (bấm **`Tắt camera AI`** để ngắt và tắt đèn webcam ngay lập tức).
   - Khi có cảnh báo té ngã: âm báo kêu nếu **`Âm báo: BẬT`** (phím tắt **`M`** để tắt/bật còi; tắt còi chỉ ghi log `MUTED_ALERT`, không tự đóng sự cố).
   - Chọn **`Tiếp nhận`** → **`Xác nhận ngã`** (hoặc **`Báo nhầm`** bắt buộc nhập lý do) → nhập ghi chú bàn giao → **`Chuyển Bác sĩ`**.
2. **Bác sĩ (`bs.minh`)** vào `/doctor/cases` (nhận realtime qua WebSocket):
   - Xem snapshot, kết quả AI tham khảo (Stage 1 + bề mặt Stage 2), ghi chú Điều dưỡng.
   - Nhập đánh giá lâm sàng & nội dung y lệnh → **`Gửi y lệnh cho Điều dưỡng`**.
3. **Điều dưỡng (`dd.thao`)** vào **`Y lệnh`** (`/nurse/orders`):
   - Nhập ghi chú thực hiện (`execution_note`) → **`Hoàn tất / Đóng sự cố`** (`RESOLVED`).

---

## 6. Kiểm thử & Dọn dữ liệu demo

```powershell
# Chạy 9 test nghiệm thu Backend (SQLite cô lập, không ảnh hưởng DB PostgreSQL thật)
cd e:\Code\fall_human_detected\backend
.\.venv\Scripts\pytest.exe -q

# Dọn sạch incidents, doctor_orders, logs & snapshots trước buổi demo
# (giữ nguyên tài khoản, phòng, giường, camera, hồ sơ bệnh nhân)
.\.venv\Scripts\python.exe -m app.db.reset_demo
```
*(Thêm `-y` nếu muốn xóa ngay không hỏi xác nhận.)*

---

## 7. Xử lý lỗi thường gặp

- **`service "backend" is not running` khi chạy `docker compose exec`:** chưa chạy `docker compose --env-file .env.docker up -d --build` hoặc cổng `8000` đang bị `uvicorn` local chiếm.
- **`Failed to fetch` ở màn đăng nhập:** backend chưa chạy hoặc lệch cổng (`http://localhost:8000` cho dev local, `http://localhost` cho Docker Nginx).
- **`[WinError 10048]` khi chạy `uvicorn`:** cổng `8000` đang bị tiến trình cũ chiếm — đóng terminal cũ hoặc dùng `Stop-Process -Id <PID> -Force`.
- **`password authentication failed`:** kiểm tra lại mật khẩu PostgreSQL trong `backend/.env` hoặc `.env.docker`.
- **Không thấy người toàn thân trên webcam laptop:** đặt camera lùi ra khoảng 2–3 m để YOLOv8n-Pose thấy đủ vai–hông–chân.
