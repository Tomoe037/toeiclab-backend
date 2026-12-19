# FREE và PRO · Policy đã bật trên tiến trình thử 3104, tắt trên 3102

Nguồn cấu hình tập trung là src/subscription/entitlement.policy.ts. Dùng chung UI và route.

| Tính năng | FREE | PRO | Đơn vị |
|---|---:|---:|---|
| Từ cá nhân | 500 | 10000 | Bản ghi hiện có |
| Bộ từ | 10 | 200 | Bộ hiện có |
| Sinh Reading | 2 | 20 | Đoạn/ngày |
| Sinh hội thoại | 1 | 10 | Hội thoại/ngày |
| AI giải thích | 5 | 50 | Kết quả/ngày |
| TTS | 2 | 20 | Audio mới/ngày |
| Chấm Writing và Speaking | 2 | 20 | Tổng lượt/tuần |
| Phân tích lịch sử | 7 ngày | Toàn bộ | Phạm vi xem |

Cả hai có Auth, Onboarding, Dashboard cơ bản, flashcard, spaced repetition, lộ trình cá nhân hóa cơ bản và lưu lịch sử. Giới hạn xem không xóa lịch sử hoặc thay đổi cách tính streak. Không đặt quota tháng khi chưa có định mức. Với analytics, limit=null nghĩa là toàn bộ, remaining không áp dụng. Xem [quy trình](subscription-proposal.md).

Mã theo thứ tự bảng gồm vocabulary, sets, reading, dialogue, explanation, tts, writingSpeaking, analytics. explanation và writingSpeaking chỉ có policy.
