# JSON mẫu import học liệu (Admin)

Mỗi file là body hợp lệ cho `POST /api/admin/content/{type}/import/preview` (và `/import/confirm` kèm `digest` trả về).

| File | type | Ghi chú |
|---|---|---|
| writing.import.json | writing | id `sample-writing-01` |
| speaking.import.json | speaking | id `sample-speaking-01` |
| exams.import.json | exams | id `sample-exam-01`, nhóm câu hỏi (groups) Part 5-7 mini, `version` 1 |
| grammar.import.json | grammar | Grammar chỉ ghi đè bài có sẵn (topic cố định) nên file có `"override": true` |

Quy trình: preview -> kiểm tra `valid/invalid/digest` -> confirm (tạo bản **draft**) -> publish bằng `POST .../{id}/status`.
Import không ghi đè mục tĩnh nếu thiếu `override:true`; trùng slug trả 409/400. Không có đáp án nào bị lộ cho học viên trước khi nộp bài.

## Gói demo
`demo-pack/` chứa bộ nội dung hoàn chỉnh (Grammar, Exam Part 5-7, Writing, Speaking) tự biên soạn, đúng định dạng import ở trên. Nạp bằng `scripts/database/seed-demo-content.cjs` (xem `docs/deployment-readiness.md`) hoặc import từng file qua Admin API.
