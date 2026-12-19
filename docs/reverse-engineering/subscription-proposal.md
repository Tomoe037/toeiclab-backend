# BE-PLAN-02 · Runtime trial

Migration Plan1797700000000 chỉ chạy trên toeiclab_migration_test (3307), sau khi phục hồi thử và so checksum 18 bảng. Không có payment. GET /api/subscriptions/me dùng SessionGuard, trả plan FREE hoặc PRO, status default hoặc active, expiresAt UTC hoặc null, enforcement và features[]. Mỗi dòng có feature, window, limit, used, reserved, remaining, resetAt. Với analytics dùng limit ngày, used và remaining null. Gói hết hạn trở lại default. Không tự tạo hàng FREE.

Trên 3102 enforcement=false để giữ tương thích Round 02. Báo tồn kho thật, usage chỉ gồm lần đã ghi khi bật enforcement. Không suy ra lượng dùng provider trước đó. Tiến trình tạm 3104 bật PLAN_ENFORCEMENT=true trong verify-plan.cjs. Khi áp dụng cho mọi tiến trình phải đồng bộ flag để không có đường ghi bỏ qua hạn mức.

## Gói

Không có grant hợp lệ thì FREE, kể cả ADMIN. Mỗi hàng user_subscriptions là một grant PRO. starts_at ≤ now < expires_at, kết thúc sớm khi revoked_at ≤ now. Chỉ có SubscriptionService.change nội bộ, kiểm tra role ADMIN và trạng thái trong DB. Chưa mở HTTP quản trị. Khi mở cần SessionGuard + Roles(ADMIN), Origin và CSRF. Hàm hiện tại ghi người cấp/thu hồi, thời điểm, lý do. Khóa hàng tài khoản đích trước khi kiểm tra trùng kỳ. Từ chối kỳ giao nhau, replay request cấp cùng dữ liệu, trả 409 khi dùng lại khóa khác dữ liệu. Thu hồi lặp không đổi lịch sử. Không tự gia hạn. Tính lại quyền ở mỗi thao tác nhạy cảm, cache tối đa tới hạn và hủy khi revoke.

FE dùng chung route. Đã có lookup theo tài khoản đăng nhập trả plan, expiresAt, features gồm feature, window, limit, remaining và thời điểm reset. Backend kiểm tra lại khi thực hiện. Chính sách tập trung theo [ma trận](entitlement-matrix.md). Sau hạ gói vẫn đọc, sửa, xóa khi FK cho phép và học dữ liệu cũ. Chỉ chặn tăng số lượng vượt hạn, không cắt dữ liệu. Dùng cùng kỳ, không đặt lại usage khi đổi gói.

## Ghi nhận nguyên tử

1. Xác minh chủ và cache kết quả trước khi đặt chỗ. Khóa users theo ID trong transaction ngắn. Tra feature_usage theo chủ, tính năng và request_id. Hash khác trả 409. Nếu hoàn thành trả lại result_ref, nếu chạy dở trả trạng thái đang xử lý. Không gọi provider lần hai. Với kho, kiểm tra số lượng thực và ghi trong cùng khóa, import chỉ tính từ mới.
2. Xác định đầu ngày, thứ Hai hoặc ngày 1 của tháng tại Asia/Ho_Chi_Minh, lưu biên UTC, kỳ nửa mở. remaining = max(0, limit − charged − reserved). Cộng committed theo charged_units, reserved và unknown theo reserved_units. Khi thiếu trả 429 và thời điểm reset. Kiểm tra mọi tính năng trong lô trước khi commit đặt chỗ. BE04 dùng số lượng thực yêu cầu, bỏ qua count 0 và cache hit.
3. Gọi provider ngoài transaction. Khóa tự sinh theo phiên BE04 hoặc nội dung và hash BE05. Trùng đang giữ chỗ trả 409, cache đã lưu trả lại trước bước đặt chỗ. Thành công ghi usage theo số mục thật trong transaction lưu kết quả. Lỗi không công bố kết quả sẽ release, kể cả rollback. Token riêng mỗi lượt ngăn ghi trễ sau khi lease 15 phút hết hạn. Thu hồi lease cũ khi đặt chỗ tiếp hoặc qua recover. Chưa đối soát hóa đơn bên cung cấp khi timeout. Chưa có worker nền.

Quota tính theo ngày 00:00 Việt Nam hoặc tuần từ thứ Hai. Kiểm tra kho trong transaction khóa users và bộ từ. Thêm từ và Excel đếm sau lọc trùng, rollback cả lô nếu tăng vượt trần. Hạn analytics chỉ áp dụng include=metrics, FREE phải chọn today, 7d hoặc custom nằm trong 7 ngày gần nhất. Mặc định all bị từ chối khi enforcement bật. Lịch sử thô EP-42 và chuỗi Dashboard vẫn giữ. Chưa có nghiệp vụ giải thích AI và chấm Writing/Speaking.

Lỗi gồm statusCode, code, message, feature. FEATURE_NOT_AVAILABLE 403, PLAN_LIMIT_EXCEEDED 409, QUOTA_EXCEEDED 429. Nếu cần rollback, tắt enforcement và giữ hai bảng cùng ledger. Chưa có migration cho nguồn.
