# Stage 3 Web Demo — AAL Telecare (FastAPI + WebSocket + Privacy Skeleton Canvas)

## Cách 1: Demo ngay lập tức cho cô xem (Không cần cài thêm gì)
1. Mở trực tiếp file `templates/index.html` bằng Chrome hoặc Microsoft Edge.
2. Dashboard tự chạy ở chế độ **Demo Mô phỏng** với 17 khớp COCO vẽ mượt 60 FPS trên Canvas.
3. Bấm các nút kịch bản ở dưới Canvas:
   - **1. Đi lại bình thường (ADL)**: `RF score < 0.42`, thẻ **AN TOÀN**.
   - **2. Cúi nhặt đồ (ADL)**: `RF score` tăng nhẹ rồi giảm, không báo động giả.
   - **3. Ngã sàn gạch (`Tile → ĐỎ`)**: Vượt ngưỡng `0.42` → Stage 2 đoán `Tile` → bật thẻ **ĐỎ**, còi (nếu bật âm thanh) và hộp xác nhận điều dưỡng.
   - **4. Ngã lên giường (`Bed → VÀNG`)**: Stage 2 đoán `Bed` → thẻ **VÀNG**.
   - **6. Test Mất kết nối**: Minh họa nguyên tắc không bao giờ báo "An toàn" khi mất kết nối.
4. Bấm **JSON Live** trên thanh tiêu đề để show cho cô xem cấu trúc gói tin WebSocket.

## Cách 2: Chạy Backend FastAPI + WebSocket thật (Chế độ Mock)
```powershell
pip install -r requirements_stage3.txt
python app.py --mode mock --host 0.0.0.0 --port 8000
```
Mở trình duyệt tại `http://localhost:8000` (hoặc `http://<IP-LAN>:8000` trên máy khác trong cùng mạng).

## Cách 3: Chạy Backend kết nối Webcam / Video thật với `fall_e2e_fullft`
(Chạy bằng môi trường Python Stage 2 đã cài thêm `requirements_stage3.txt`, giải nén `fall_e2e_fullft.zip` và trỏ `--e2e-root`):
```powershell
python app.py --mode pipeline --source 0 --e2e-root "D:\sleep\fall_e2e_fullft" --host 0.0.0.0 --port 8000
```
