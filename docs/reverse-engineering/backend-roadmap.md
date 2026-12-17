# Lộ trình 80/20

1. **P0 • Một lát cắt tích hợp thật.** Chốt chuỗi BIGINT, cookie hoặc Bearer, proxy và CSRF, owner mapping, định dạng lỗi, EP-10/11 và lựa chọn EP-14. Thay mock bằng HTTP adapter sau feature flag ở FE khi được duyệt. Giữ API BE01, thử tạo bộ → thêm một từ → đọc → import → phân tích bằng tài khoản thử. Có thể chạy local trước, cấm public khi chỉ có DEV_USER_ID. Gate là test hai chủ sở hữu và fixture contract xanh.
2. **P1 • Dùng được học liệu.** Kiểm thử BE04 với một bộ do dự án sở hữu và ngân sách provider giới hạn. Dùng hội thoại đã lưu để làm EP-27/29, sau đó EP-28 nếu FE giữ videoUrl, rồi EP-30/31. Chốt TTS, quyền lưu giọng, giới hạn phí, private storage, thời hạn file và player. Gate là phát thật, tua được, phụ đề khớp, restart và retry không nhân file.
3. **P1 • Khép vòng học.** EP-38–41 ưu tiên flashcard → ôn → xem số đến hạn qua EP-01. Song song về thiết kế, chốt snapshot và deadline cho EP-32–37, giới hạn một content đầu tiên. Chỉ mở điểm số khi chống nộp đôi và ẩn đáp án đạt. EP-42/43 đọc sự kiện thật, bổ sung KPI EP-01. Không dùng điểm giả để bật trọng số lịch sử.
4. **P2 • Chỉ mở rộng sau đo tải.** Batch, phân trang, job bền vững, sinh từng loại, track tiêu chuẩn, nhóm nhiều passage. Cần chốt referenceIds và analyzedAt cấp bộ riêng. **P3** hoãn đề full, nhận dạng giọng, rubric viết và gamification.

Quyết định duyệt đầu tiên là cơ chế Auth, adapter và tính tương thích BE01. Không phụ thuộc LLM/TTS để hoàn thành mốc này. Giữ đường rollback về adapter cũ trong môi trường demo, không trộn dữ liệu mock và thật trên production.
