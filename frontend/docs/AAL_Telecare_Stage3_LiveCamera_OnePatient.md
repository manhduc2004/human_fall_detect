# AAL Telecare — Đặc tả bàn giao Stage 3
## MVP camera thật, một phòng, một bệnh nhân

**Đối tượng nhận:** Người phát triển Stage 3 Web  
**Phạm vi người dùng:** Điều dưỡng và Bác sĩ  
**Nguồn giám sát:** Một camera thật, một phòng, một bệnh nhân  
**Mục tiêu MVP:** Nhận luồng camera trực tiếp, chạy AI Stage 1–2, tạo cảnh báo và lưu quy trình xử lý sự cố.

> MVP này không phát lại các video thử nghiệm đã ghi trước. Camera phải đang truyền hình ảnh trực tiếp và AI phải suy luận trên các frame mới của camera. Kết quả CSV/JSON cũ chỉ dùng để hiểu schema, đối chiếu thuật toán và làm test hồi quy; không được dùng làm sự kiện live.

## 1. Bối cảnh và phạm vi

MVP triển khai thử trong **một phòng có một bệnh nhân được giám sát bởi một camera**. Camera được cấu hình cố định với phòng, giường và hồ sơ bệnh nhân demo. Khi Stage 1 xác nhận nghi ngờ té ngã, hệ thống lấy ảnh/frame sự kiện để Stage 2 phân loại bề mặt, rồi gửi một cảnh báo đến giao diện Điều dưỡng.

| Nội dung | Phạm vi MVP |
|---|---|
| Không gian | Một phòng, một giường, một bệnh nhân |
| Camera | Một camera thật, stream trực tiếp; giao thức/địa chỉ cần xác nhận với người quản lý thiết bị |
| Người dùng | Điều dưỡng và Bác sĩ; không có vai trò nhân viên kỹ thuật trong UI MVP |
| AI | Stage 1 và Stage 2 chạy trên ảnh/frame mới nhận từ camera |
| Hồ sơ | Dùng dữ liệu bệnh nhân giả lập; gắn nhãn rõ “Dữ liệu demo” |
| Lưu trữ | Database lưu sự cố, trạng thái xử lý, ghi chú, y lệnh và audit trail |
| Ngoài phạm vi | Nhiều phòng, nhiều bệnh nhân, nhiều camera, phát lại video nghiên cứu, tích hợp bệnh án thật, thông báo SMS/điện thoại |

**Lưu ý:** Bỏ menu kỹ thuật khỏi sản phẩm MVP. Cấu hình camera, model và server do developer thiết lập bằng file cấu hình hoặc biến môi trường, không cần làm thành màn hình quản trị cho người dùng.

## 2. Luồng hệ thống end-to-end

```mermaid
flowchart TD
    A[Camera thật trong phòng] --> B[Backend nhận stream]
    B --> C[Stage 1: YOLO Pose + RF + InactivityGate]
    C -->|Không xác nhận ngã| D[Tiếp tục giám sát]
    C -->|Xác nhận sự kiện| E[Stage 2: Florence-2 phân loại bề mặt]
    E --> F[Backend tạo incident và lưu database]
    F --> G[Web Điều dưỡng nhận cảnh báo qua WebSocket]
    G --> H[Điều dưỡng xác minh / báo nhầm / chuyển Bác sĩ]
    H --> I[Bác sĩ ghi đánh giá hoặc y lệnh]
    I --> J[Điều dưỡng cập nhật xử lý và đóng sự cố]
```

### Diễn giải các Stage

1. **Stage 1 — Detect:** nhận frame mới từ camera, chạy YOLOv8n-Pose để trích xuất pose; tạo đặc trưng chuyển động; Random Forest phát hiện ứng viên; InactivityGate xác minh sự kiện theo logic hiện có.
2. **Stage 2 — Understand:** chỉ chạy khi có sự kiện phù hợp từ Stage 1; nhận frame/snapshot của sự kiện và trả về nhãn bề mặt cùng trạng thái model.
3. **Stage 3 — Act:** tạo incident duy nhất, đẩy cảnh báo realtime tới điều dưỡng, lưu dữ liệu và cho phép bác sĩ/điều dưỡng xử lý qua quy trình có phân quyền.

Stage 2 không được chạy cho mọi frame nếu không cần thiết; ưu tiên gọi khi Stage 1 đã tạo ứng viên/xác nhận để giảm tải.

## 3. Đầu vào cần có để chạy với camera thật

### 3.1. Camera và môi trường

- Một camera hoạt động trong phòng; xác nhận nguồn stream được hỗ trợ: RTSP/IP camera, USB camera hoặc phương thức khác.
- Địa chỉ stream/cấu hình kết nối, độ phân giải, FPS dự kiến và khả năng truy cập từ máy chạy backend.
- Tài khoản camera nếu cần. **Không gửi mật khẩu qua tài liệu hoặc chat**; cung cấp qua biến môi trường/secret khi cài đặt.
- Máy chạy backend có đủ khả năng xử lý Stage 1–2; ghi rõ CPU/GPU, hệ điều hành và phiên bản driver/thư viện.
- Một bảng cấu hình cố định: `camera_id → room_id → bed_id → patient_id`.
- Nếu camera nhìn thấy người khác ngoài bệnh nhân mục tiêu hoặc không bao quát rõ giường, cần điều chỉnh góc nhìn/ROI trước khi bật cảnh báo.

### 3.2. Thành phần AI runtime

Tài liệu và kết quả AI cũ chưa tự động tạo thành dịch vụ suy luận live. Người triển khai cần nhận và cấu hình:

- Mã nguồn inference Stage 1 có thể nhận frame liên tục và trả trạng thái/candidate.
- Trọng số YOLO Pose và Random Forest đúng phiên bản được dùng trong nghiên cứu.
- Mã nguồn/đóng gói inference Stage 2 Florence-2 và trọng số fine-tuned cần thiết.
- File cấu hình ngưỡng, temporal window/stride và điều kiện InactivityGate.
- Schema kết quả AI: `camera_id`, `event_id/candidate_id`, thời gian, trạng thái Stage 1, RF score nếu hợp lệ, gate reason, surface, model status và snapshot reference.
- Endpoint hoặc interface giữa AI pipeline và backend; thống nhất lỗi, timeout và trạng thái model unavailable.

> Chỉ có `results.csv`, `result.json`, `rf_debug.csv`, `gate_debug.csv` và snapshot offline **không đủ để suy luận trên camera thật**. Cần model artifacts và hàm/API inference chạy được trên frame live.

### 3.3. Tài liệu hiện có nên dùng

| File/gói hiện có | Cách dùng trong MVP live |
|---|---|
| `My_Implementation/stage1_pose/extract_pose_urfd.py` | Tham khảo cách trích pose/đặc trưng; cần điều chỉnh thành inference theo frame camera |
| `My_Implementation/stage1_train/train_stage1_baseline.py` | Tham khảo huấn luyện RF; cần có model artifact đã lưu để inference |
| `My_Implementation/stage1_train/evaluate_stage1_temporal.py` | Tham khảo logic đánh giá temporal, không phải dịch vụ live |
| `My_Implementation/stage2_surface/run_stage2_demo.py` | Tham khảo Stage 2 demo; xác minh chính xác đầu vào và model runtime trước tích hợp |
| `STAGE3_AI_DATA/results/*` | Schema, sample output, threshold/status và kiểm thử hồi quy offline |
| `STAGE3_AI_DATA/camera_mapping.csv` | Tham khảo; tạo mapping mới cho một camera/phòng/giường/bệnh nhân |
| `patients.csv`, `locations.csv`, `staff.csv`, `demo_database_seed.json` | Seed dữ liệu demo; rút gọn còn một phòng/một bệnh nhân và nhân viên liên quan |
| `stage3_khoi_deliverables.zip` | Use Case, Sequence, ERD, UI prototype và tham khảo `gen_data.py`; không dùng script phát lại làm live AI |
| `fall_detection_dashboard_demo_vi.zip` | Tham khảo Integration Contract, kiến trúc và checklist |

Không cần đưa 8 MP4 vào bản live MVP. Có thể giữ chúng ngoài phạm vi triển khai chính để test thuật toán và hồi quy.

## 4. Yêu cầu Stage 3 Web

### Backend

- Nhận frame/stream từ camera qua adapter phù hợp; frontend không kết nối thẳng tới model.
- Điều phối Stage 1 rồi Stage 2 theo event; ghi nhận lỗi và thời gian xử lý.
- API cho đăng nhập, trạng thái camera, bệnh nhân, incident, review, y lệnh và lịch sử.
- WebSocket hoặc cơ chế push tương đương để cập nhật cảnh báo tức thời.
- Lưu sự cố và audit log vào database; thao tác lặp không tạo nhiều incident trùng.
- Có trạng thái rõ khi camera mất tín hiệu, model lỗi hoặc Stage 2 chưa trả kết quả.

### Frontend — Điều dưỡng

Menu: **Tổng quan phòng · Giám sát bệnh nhân · Trung tâm cảnh báo · Hồ sơ bệnh nhân · Sự cố/Lịch sử · Y lệnh**.

Màn giám sát chính hiển thị:

- Tên, mã bệnh nhân, tuổi (nếu được phép), phòng/giường.
- Khung camera live, nhãn camera online/offline và thời điểm cập nhật cuối.
- Trạng thái AI riêng: đang giám sát, nghi ngờ, đang xác minh, xác nhận ngã.
- Surface của Stage 2 khi có kết quả; không bịa surface/confidence nếu model không cung cấp.
- Cảnh báo và hành động rõ: **Tiếp nhận**, **Xác nhận ngã**, **Báo nhầm** (yêu cầu lý do), **Chuyển Bác sĩ**.
- Cảnh báo không che mất video; âm báo có bật/tắt riêng. Tắt tiếng không đồng nghĩa xác nhận.

### Frontend — Bác sĩ

Menu: **Tổng quan ca được chuyển · Ca cần đánh giá · Hồ sơ liên quan · Y lệnh/Ghi chú · Lịch sử sự cố**.

Bác sĩ xem incident đã chuyển, bệnh nhân/phòng/giường, timestamp, snapshot/clip ngắn nếu được cho phép, kết quả AI và ghi chú điều dưỡng; có thể nhập đánh giá/y lệnh và gửi lại để điều dưỡng tiếp tục xử lý.

## 5. Luồng nghiệp vụ và trạng thái

```text
AI phát hiện → Đang xác minh → AI xác nhận ngã → Chờ điều dưỡng
→ Điều dưỡng tiếp nhận → Xác nhận ngã hoặc Báo nhầm
→ (nếu cần) Chuyển Bác sĩ → Bác sĩ ghi đánh giá/y lệnh
→ Điều dưỡng cập nhật thực hiện → Đóng sự cố
```

Mỗi incident cần tối thiểu: `incident_id`, `camera_id`, `room_id`, `bed_id`, `patient_id`, thời điểm server, thời điểm tương đối trong stream, trạng thái Stage 1/2, snapshot reference nếu được lưu, trạng thái xử lý, người thao tác, ghi chú và lịch sử thay đổi.

Nếu stage 1 xác nhận event trước khi Stage 2 hoàn tất, UI hiển thị “Đang phân tích bề mặt”; khi Stage 2 trả kết quả thì cập nhật đúng incident đó, không tạo incident mới.

## 6. Bố cục giao diện mong muốn

```text
┌──────────────────┬─────────────────────────────────────────────────────┐
│ AAL Telecare     │ Phòng 01 · Bệnh nhân đang được giám sát · LIVE      │
│                  ├────────────────────────────────────┬────────────────┤
│ Tổng quan        │                                    │ CẢNH BÁO       │
│ Giám sát         │        CAMERA LIVE                 │ Trạng thái AI  │
│ Cảnh báo         │        Privacy view / video        │ Surface        │
│ Hồ sơ bệnh nhân │        (một bệnh nhân)             │ Timestamp      │
│ Sự cố / Lịch sử │                                    │ Tiếp nhận      │
│ Y lệnh           ├────────────────────────────────────┴────────────────┤
│                  │ Timeline sự kiện · AI status · lịch sử thao tác     │
└──────────────────┴─────────────────────────────────────────────────────┘
```

Phong cách: dashboard y tế hiện đại, tương phản tốt, chữ dễ đọc, trạng thái có cả màu và nhãn. Thứ tự ưu tiên: **người bệnh/vị trí → cảnh báo/hành động → camera → giải thích AI**. Bản MVP chỉ có một giường, nên không cần grid nhiều camera.

## 7. Tiêu chí nghiệm thu

- [ ] Kết nối và hiển thị được camera thật; ghi rõ LIVE hoặc mất kết nối, có thời điểm cập nhật cuối.
- [ ] Stage 1 chạy trên frame live; không lấy sự kiện từ CSV cũ để giả lập live.
- [ ] Khi Stage 1 xác nhận, chỉ tạo một incident cho event đó; event Stage 2 cập nhật cùng incident.
- [ ] Có thể xác minh bằng luồng camera thực tế; ghi nhận false alarm và lý do.
- [ ] Điều dưỡng tiếp nhận/chuyển ca; bác sĩ xem và nhập đánh giá/y lệnh; hai vai trò nhận cập nhật từ backend.
- [ ] Trạng thái và audit history vẫn còn sau refresh/restart backend.
- [ ] Có test cho camera disconnect/reconnect, AI timeout, Stage 2 timeout, duplicate event, false alarm, role permission và database persistence.
- [ ] Tài liệu bàn giao có source code, file cấu hình mẫu không chứa secret, schema/seed, API contract, hướng dẫn cài đặt và log kiểm thử.

## 8. Giới hạn và mở rộng

MVP chỉ chứng minh luồng **một camera thật → AI Stage 1–2 → cảnh báo Web → con người xử lý** trong một phòng và một bệnh nhân. Chưa tuyên bố là hệ thống y tế đã được xác thực lâm sàng. Sau khi MVP ổn định mới mở rộng nhiều giường, nhiều camera, nhiều phòng, dashboard kỹ thuật hoặc tích hợp hệ thống bệnh viện.

**Điểm cần xác nhận trước khi bắt đầu:** loại camera/giao thức stream; máy chạy inference và model artifacts; camera có góc nhìn riêng bệnh nhân hay không; ngưỡng/điều kiện cảnh báo dùng đúng phiên bản nghiên cứu nào; chính sách lưu snapshot/video và thời hạn lưu.
