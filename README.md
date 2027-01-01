# AAL Telecare — Stage 3 MVP

Hệ thống giám sát té ngã bằng camera trực tiếp (1 phòng `ROOM-01`, 1 giường `BED-01`, 1 bệnh nhân `PT-001`, 1 camera `CAM-P01-G01`, 2 vai trò **Điều dưỡng (`NURSE`)** và **Bác sĩ (`DOCTOR`)**).

> **Lưu ý y khoa:** AI (YOLOv8n-Pose + Random Forest Stage 1 & Florence-2-base Full FT Stage 2) chỉ hỗ trợ phát hiện và cảnh báo; không chẩn đoán chấn thương hay ra y lệnh.

---

## 1. Cấu trúc dự án

```text
fall_human_detected/
├── backend/       # Python + FastAPI + PostgreSQL + SQLAlchemy 2.0 + WebSocket + AI Stage 1–2
├── frontend/      # React + TypeScript + TailwindCSS + React Router
└── README.md      # Hướng dẫn cài đặt & sử dụng (file này)
```

---

## 2. Yêu cầu môi trường (Windows)

- **Python** 3.11+ (khuyến nghị venv riêng trong `backend/.venv`)
- **Node.js** 18+ và **Yarn** (`npm install -g yarn`)
- **PostgreSQL** đã tạo sẵn database **`telecare`** (từ script SQL schema)
- *(Tùy chọn cho `AI_MODE=live`)* GPU NVIDIA hỗ trợ CUDA (ví dụ RTX 3050 6GB) + webcam hoặc camera RTSP

---

## 3. Hướng dẫn cài đặt & chạy Backend (`backend/`)

### Bước 1: Tạo môi trường ảo và cài thư viện Web
Mở **Windows PowerShell**:
```powershell
cd e:\Code\fall_human_detected\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-backend.txt
```

### Bước 2: (Tùy chọn) Cài thư viện AI để chạy camera thật (`AI_MODE=live`)
Đảm bảo gói model đã giải nén tại `backend/model_artifacts/fall_e2e_fullft/`, kiểm tra GPU bằng `nvidia-smi`, rồi cài đúng phiên bản:
```powershell
pip install torch==2.10.0+cu128 torchvision==0.25.0+cu128 --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements-ai.txt
```

### Bước 3: Cấu hình file `.env`
```powershell
Copy-Item .env.example .env
```
Mở `backend/.env` và điền thông tin của máy bạn:
```env
AI_MODE=mock
# Đổi thành AI_MODE=live nếu muốn chạy webcam/RTSP + YOLO + Florence-2 thật

DATABASE_URL=postgresql+psycopg://postgres:MAT_KHAU_POSTGRES@localhost:5432/telecare
JWT_SECRET_KEY=chuoi_bi_mat_ngau_nhien_it_nhat_32_ky_tu
CAM_P01_G01_STREAM_URL=0
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```
*(Nếu mật khẩu PostgreSQL có ký tự đặc biệt: `@` → `%40`, `#` → `%23`, `$` → `%24`, `:` → `%3A`.)*

### Bước 4: Đánh dấu Alembic & Seed dữ liệu demo (chỉ cần chạy 1 lần đầu)
```powershell
alembic stamp head
python -m app.db.seed
```

### Bước 5: Khởi động Backend
Luôn dùng **`--workers 1`** để giữ kết nối WebSocket và chỉ nạp model AI 1 lần lên VRAM:
```powershell
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 1
```
Kiểm tra nhanh:
- Health check: `http://localhost:8000/health` (`"status": "ok"`, `"database_ok": true`)
- Swagger API Docs: `http://localhost:8000/docs`

---

## 4. Hướng dẫn cài đặt & chạy Frontend (`frontend/`)

Mở **cửa sổ PowerShell thứ 2**:
```powershell
cd e:\Code\fall_human_detected\frontend
Copy-Item .env.example .env
yarn install
yarn dev
```
Truy cập giao diện tại: **`http://localhost:5173`**

Các lệnh hữu ích khác của Frontend:
- Build kiểm tra TypeScript + Vite: `yarn build`
- Kiểm tra ESLint: `yarn lint`
- Nếu PowerShell báo lỗi chính sách `yarn.ps1`, dùng `yarn.cmd dev`.

---

## 5. Tài khoản demo & Luồng sử dụng nhanh

Mật khẩu mặc định (cấu hình qua `SEED_DEFAULT_PASSWORD` trong `backend/.env`): **`demo123`**

| Tài khoản | Vai trò | Trạng thái | Trang mặc định |
|---|---|---|---|
| `dd.thao` | Điều dưỡng (`NURSE`) | Hoạt động | `/nurse/monitor` |
| `bs.minh` | Bác sĩ (`DOCTOR`) | Hoạt động | `/doctor/cases` |
| `dd.khoa` | Điều dưỡng (`NURSE`) | Tạm khóa (`is_active = false`) | Bị chặn đăng nhập (`403`) |

### Luồng thao tác chuẩn trên giao diện
1. **Điều dưỡng (`dd.thao`)** mở `/nurse/monitor`:
   - Bấm **`Luồng MJPEG Backend`** để xem trực tiếp camera có khung bao người + 17 khớp xương COCO (khi backend ở `AI_MODE=live`).
   - Khi có sự cố ngã: hệ thống phát âm báo (nếu **`Âm báo: BẬT`**, phím tắt **`M`** để tắt/bật còi; tắt còi chỉ ghi `MUTED_ALERT`, không tự đóng sự cố).
   - Chọn **`Tiếp nhận`** → **`Xác nhận ngã`** (hoặc **`Báo nhầm`** kèm lý do bắt buộc) → nhập ghi chú bàn giao → bấm **`Chuyển Bác sĩ`**.
2. **Bác sĩ (`bs.minh`)** mở `/doctor/cases` (có thể mở ở tab/trình duyệt thứ 2 để thấy đồng bộ tức thời):
   - Xem ảnh snapshot, kết quả AI tham khảo (Stage 1 + bề mặt Stage 2), ghi chú Điều dưỡng.
   - Nhập đánh giá lâm sàng & nội dung y lệnh → bấm **`Gửi y lệnh cho Điều dưỡng`**.
3. **Điều dưỡng (`dd.thao`)** mở mục **`Y lệnh`** (`/nurse/orders`):
   - Nhập ghi chú thực hiện (`execution_note`) → bấm **`Hoàn tất / Đóng sự cố`** (`RESOLVED`).

---

## 6. Kiểm thử & Dọn dữ liệu trước buổi demo

### Chạy kiểm thử nghiệm thu Backend (`pytest`)
Test chạy trên DB SQLite cô lập, **không ảnh hưởng** dữ liệu PostgreSQL `telecare`:
```powershell
cd e:\Code\fall_human_detected\backend
.\.venv\Scripts\pytest.exe -q
```

### Dọn sạch sự cố, y lệnh, log & ảnh snapshot trước khi demo
Giữ nguyên tài khoản, phòng, giường, camera và hồ sơ bệnh nhân:
```powershell
cd e:\Code\fall_human_detected\backend
.\.venv\Scripts\python.exe -m app.db.reset_demo
```
*(Thêm `-y` để xóa ngay không cần hỏi lại.)*

---

## 7. Xử lý lỗi thường gặp

- **`Failed to fetch` ở màn đăng nhập:** Backend `uvicorn` chưa chạy hoặc chạy khác cổng `8000`.
- **`[WinError 10048]` khi chạy `uvicorn`:** Cổng `8000` đang bị một terminal backend khác chiếm — đóng terminal cũ trước khi chạy lại.
- **`password authentication failed`:** Kiểm tra lại mật khẩu PostgreSQL trong `backend/.env`.
- **Webcam không mở được khi bật `AI_MODE=live`:** Không bấm nút `Bật webcam demo` trên trình duyệt cùng lúc vì Windows chỉ cho 1 ứng dụng dùng webcam; hãy dùng nút **`Luồng MJPEG Backend`**.
