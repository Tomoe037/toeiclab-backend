# Quyết định 24 giờ • chưa triển khai

Giả định một kỹ sư đã quen repo, giờ làm việc thực, không cộng thời gian chờ API key, phê duyệt, bản quyền hay bàn giao FE. Ước lượng [theo gap](05-api-gap-analysis.md). Mục tiêu 24 giờ phù hợp demo local có điều kiện. Không đủ cho production hoặc đề Part 1–7 có chấm đầy đủ. Giữ NestJS và TypeORM, không tách AI sang Python.

|Thứ tự|Thời gian|Kết quả có thể bàn giao|
|---|---|---|
|1|2–4h|Chốt và sửa G02 sau duyệt, kiểm thử 0/1, 1/0, 0/0 và cache. Tách test DB.|
|2|2–4h|Chốt G03/G07, FE adapter tối thiểu cho session đã lưu và content, xác nhận đơn vị mốc và browser phát được file có quyền. Không nhận làm toàn bộ adapter kho từ trong mốc này.|
|3|12–22h|BE05 audio EP27/29 trên dialogue có sẵn, subtitle EN/VI theo câu, kiểm tra owner trước tạo/đọc, staging kín, cache theo cấu hình. Đo duration từ frame từng clip, đối chiếu file ghép trước bật verified. Dùng metadata bảng hiện có.|
|4|3–6h|Kiểm thử phát, tua, reload, retry, lỗi giữa chừng, đồng thời và khác chủ trên DB thử. Xác nhận lại BE02 phân Part 1–7, BE03 budget và BE04 mock.|

Tổng 19–36h, 24h ở phía thuận lợi của khoảng. Điều kiện là đã có dialogue hợp pháp, TTS khả dụng và FE nhận audio + transcript. session-shadowing.tsx:284–344 hiện ưu tiên videoUrl, nhánh khác dùng Web Speech. Nếu giữ player hiện tại, cần xác nhận MP4 và dự trù thêm 8–16h. LLM thật riêng 3–6h sau duyệt phí. Khi không có TTS, chỉ nghiệm thu pipeline giả lập, không gọi là Shadowing thật. Nếu chưa chốt FE, ưu tiên G02 và bộ test tích hợp an toàn.

Sau demo, chặn phát hành công khai đến khi G01 và G16 đạt. Tận dụng RAG Part 1–7 và phiên cá nhân trước. Nối G09–10 theo nhóm câu hợp pháp và G11–12 để tạo lịch sử thật, sau đó mới G06 thích nghi. Duyệt riêng thời điểm phân tích, nguồn có cấu trúc, jobs, standard track. **PROPOSAL — REQUIRES APPROVAL** cho mọi thay đổi schema. Không chấp nhận MVP bằng cách bỏ LLM, RAG, cá nhân hóa, 7 Part hoặc Shadowing. Chúng có mức hoàn thiện khác nhau và cần các mốc riêng.
