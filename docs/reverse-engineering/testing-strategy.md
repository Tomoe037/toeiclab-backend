# Kiểm thử và bằng chứng

## Đã chạy trong audit

- node node_modules/jest/bin/jest.js --runInBand --silent đạt 7 suite, 15/15. Các spec gồm app.controller, retrieval.service, vocabulary-excel, vocabulary-analysis.service, learning-plan.engine, content-validation và content-llm.provider.
- node node_modules/jest/bin/jest.js --config test/jest-e2e.json --runInBand --silent đạt 1/1. test/app.e2e-spec.ts chỉ GET / qua AppModule. Không chạy bootstrap main.ts, không kiểm tra /health hoặc 20 route protected.
- Đọc metadata MySQL, không kiểm thử ghi nghiệp vụ. Không chạy migration, build, lint --fix, LLM/TTS thật, Postman hay E2E frontend trong audit. Báo cáo trước của người dùng là nguồn riêng.

## Kế hoạch sau phê duyệt

Dùng DB test tách riêng cùng version MySQL, fixtures tự tạo cho A và B, hai phiên và hai bộ, cả ID vượt JS safe integer. Không dùng tài khoản production. Dùng lại collection Postman hiện có để kiểm thử nhanh API ToeicLab. Dùng Supertest cho regression và Playwright trên FE của dự án với adapter thật. Kiểm tra từng EP ở api-contract.md và ma trận. Request mutation dùng dữ liệu riêng, đối soát hàng và file trước/sau.

|Nhóm|Ca và điều kiện pass|
|---|---|
|Auth và contract|Không danh tính 401, B đọc/sửa/xóa A 404, client chèn user_id 400 với DTO whitelist, BIGINT round trip string, 204 body rỗng, cookie mutation thiếu CSRF bị chặn nếu chọn cookie.|
|BE01|Tên trắng, 200/201 ký tự, null, UTF-8 quá byte, XLSX sai header và quá cỡ. Race nhập tay/rename/import cùng từ chỉ một bản, FK 409, rollback lỗi giữa lô.|
|BE02/03|Một/nhiều/không nguồn, null khác analyzed rỗng. Proposal giả không chi phối phân bổ, Part loại không quay lại, group nguyên và tổng phút đúng, lỗi link từ rollback phiên.|
|BE04|Provider stub sai JSON, speaker, dẫn chứng và coverage, không ghi một phần. Hai request đồng thời, restart đọc lại. Chạy smoke LLM thật riêng, ghi model, latency và số item, không lưu prompt cá nhân.|
|BE05|Hai speaker, đo đầu/giữa/cuối bằng PCM và kiểm tra thủ công phát/tua browser. Sai số đề xuất ≤50 ms so với điểm ghép, tách kiểm tra khoảng lặng. Không tính lời dịch. Cache hit, mất file, đổi voice, crash, timeout và owner khác, không để file công khai hoặc hàng nửa chừng.|
|Practice|Test mode không có đáp án trong mọi nested DTO, refresh giữ deadline, gửi hai submit khác nhau chỉ một kết quả, client giả correctAnswers không đổi điểm, câu ngoài snapshot bị từ chối.|
|Review và KPI|Fake clock tại biên ngày theo timezone, quên giữa chu kỳ, retry cùng/khác payload, hai user tách biệt, tổng theo Part khớp tổng đã chấm, không lịch sử trả null.|
|DB và vận hành|Restore trên clone, migration rehearsal khi đã duyệt, EXPLAIN trước/sau, kiểm tra tương thích reader cũ, phát hiện deadlock, xác minh log đã ẩn dữ liệu.|

Để bổ sung bằng chứng bên tham chiếu chỉ dùng giao diện công khai hoặc tài khoản được phép. Ghi thao tác, thời điểm, loại dữ liệu hiển thị và kết quả, không lưu cookie, token, đề hay media. Chưa có bằng chứng thì giữ trạng thái giả thuyết.
