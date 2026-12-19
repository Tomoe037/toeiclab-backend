# BE-DASH-02 · EP-01 đã triển khai

GET `/api/personalized/overview?tz=Asia%2FHo_Chi_Minh`. Dùng SessionGuard, cookie __Host-toeiclab và Cache-Control private, no-store. Không yêu cầu CSRF cho GET. Hồ sơ lấy riêng từ GET /api/auth/me. Chỉ nhận một tz IANA, mặc định Asia/Ho_Chi_Minh. Không truyền userId. Không nhận Bearer hoặc DEV_USER_ID.

## DashboardOverview

Xem [lịch tuần](learning-progress.md). Ví dụ rút gọn 200 tài khoản trống, đối chiếu với [OpenAPI](openapi-proposal.json) và [bàn giao](frontend-handoff.md).

```json
{
  "timezone":"Asia/Ho_Chi_Minh","hasData":false,"setCount":0,"totalWords":0,
  "continueLearning":null,"activeSessionId":null,"dueNow":null,
  "learningGoal":null,"onboardingComplete":false,"lastActivity":null,
  "streak":0,"longestStreak":0,"dailyMinutes":null,"weeklyMinutes":null,
  "questionsPracticed":null,"learnedWords":null,"dailyTasks":null,
  "weeklyTasks":null,"completedTasks":null,"xp":null,"roadmapProgress":null,
  "availability":{
    "library":true,"sessions":true,"reviews":false,"goal":false,
    "onboarding":true,"lastActivity":false,"streaks":true,"duration":false,
    "questions":false,"learnedWords":false,"tasks":false,"xp":false,"roadmap":false
  }
}
```

- hasData cho biết có ít nhất một bộ thuộc chủ. Tổng từ đếm ID riêng biệt. Khi có phiên hợp lệ, activeSessionId bằng continueLearning.sessionId. Ví dụ đã ẩn danh cho continueLearning là `{"sessionId":"42","setId":"8","title":"Trial","currentActivityType":"quiz","lastStudiedAt":"2026-12-18T08:00:00.000Z"}`. ID là chuỗi BIGINT.
- Chỉ xét phiên draft hoặc ready có settings.status in_progress, mốc UTC theo định dạng BE03 và hoạt động chưa hoàn tất. Kiểm tra chủ trên cả phiên và bộ. Ưu tiên lastStudiedAt giảm, ID giảm rồi hoạt động đang chọn nếu còn mở. Mốc này thay đổi khi sửa tên, chỉ dùng xếp thứ tự. Không có ứng viên trả null cho cả hai trường.
- reviews khả dụng khi có ít nhất một lịch thuộc chủ. dueNow đếm từ riêng biệt có lịch pending đến hạn theo CURRENT_TIMESTAMP giống BE03, gồm quá hạn. Nếu có lịch nhưng chưa đến hạn thì trả 0. Không có lịch trả null. Chỉ phản ánh lịch đã lưu, chưa có bộ tạo lịch đầy đủ. tz không thay đổi hạn tuyệt đối. Chưa có tổng theo ngày.
- [Hồ sơ](onboarding-proposal.md) trả onboardingComplete và learningGoal khi đã xác nhận. Các cờ false khác tương ứng trường null. Không suy ra streak, tiến độ hoặc thời gian học từ metadata. Bốn SELECT trên cùng snapshot REPEATABLE READ, không gọi provider. Auth vẫn cập nhật last_seen_at.
- Sai tz trả 400 `{"message":"Invalid timezone","error":"Bad Request","statusCode":400}`. Tham số ngoài danh sách hoặc tz lặp trả 400 Invalid overview query. Thiếu phiên trả 401. Giữ lỗi Nest khi truy vấn thất bại, không thay bằng dữ liệu trống.

[Phân tích nguồn ban đầu](dashboard-data-gap.md) ghi trạng thái trước BE-DASH-02. DashboardOverview cần adapter riêng cho FE, không ép kiểu sang PersonalizedOverviewData.
