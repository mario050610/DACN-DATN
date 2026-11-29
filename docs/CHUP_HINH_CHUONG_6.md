# Hướng dẫn chụp Hình 6.3–6.8 và chức năng chính sách

Đối chiếu code ngày 28/11/2026. Hướng dẫn dưới đây dùng phiên bản **local** vừa cập nhật.
Code mới chưa được đẩy hoặc triển khai lên Render trong lần chỉnh này.

## Chuẩn bị chung

1. Chạy `START_PREORA_WITH_AI.bat` ở thư mục gốc. Mở `http://localhost:5173`.
2. Tài khoản demo: `customer@preora.demo`, `seller@preora.demo`, `partner@preora.demo`,
   `admin@preora.demo`; mật khẩu ban đầu `Demo123!` (nếu chưa đổi).
3. Dùng cùng môi trường/backend cho mọi hình. Render Free và localhost có database khác nhau;
   Render có thể mất dữ liệu khi service khởi động lại. Không lấy chứng cứ SQLite local để
   khẳng định dữ liệu trên Render đã được lưu.
4. Cửa sổ desktop rộng khoảng 1366 px trở lên, zoom 100%; giữ tiêu đề/nhãn nguồn dữ liệu.
   Có thể thu sidebar bằng nút ba vạch để tăng diện tích. Dùng Win+Shift+S chụp khu vực cần thiết.
5. Không chụp mật khẩu, cookie, OTP, tài liệu pháp lý, địa chỉ hoặc điện thoại thật.
   Dùng thông tin nhận hàng thử khi thực hiện checkout.

## Hình 6.3 – Hiện thực đặt trước

**Đường đi:** Customer → Khám phá sản phẩm → chiến dịch còn nhận đơn → Giỏ hàng →
checkout → **Xem đơn hàng của tôi**. Trang cuối là `http://localhost:5173/#orders`.

1. Đăng nhập Customer. Chọn chiến dịch có trạng thái **Đang hoạt động**, ngày hiện tại nằm
   trong khoảng mở bán. Không dùng chiến dịch đã kết thúc hoặc chưa đến ngày mở bán.
2. Mở sản phẩm, chọn biến thể nếu có, thêm giỏ. Trong **Giỏ hàng**, chỉnh số lượng (ví dụ 2),
   tích món muốn mua rồi bấm **Mua hàng**. Đừng chỉ chụp số lượng mặc định trên trang sản phẩm.
3. Trang **Xác nhận đơn đặt trước** (`#checkout`): điền Họ và tên, Số điện thoại, Địa chỉ đầy đủ
   bằng dữ liệu thử; đồng ý điều kiện rồi bấm **Xác nhận đặt trước mô phỏng**.
4. Khi thấy **Đặt trước thành công**, bấm **Xem đơn hàng của tôi**. Tìm đúng mã vừa tạo.
5. Chụp dòng có **tên sản phẩm, mã PR-…, SL, ngày đặt, thanh toán, tổng tiền, trạng thái đơn**.
   Bấm **Theo dõi** nếu cần hình chi tiết hoặc timestamp; URL là `#customer-order/<mã đơn>`.

**Bằng chứng API, nên chụp thêm 6.3b:** mở F12 → Network → Fetch/XHR trước khi đặt hàng,
lọc `checkout`, chọn **POST `/api/shopping/checkout`** thành công → Response/Preview.
Mở `receipt.orders[0]`, thấy `id`, `campaignId`, `productId`, `quantity`, `createdAt`,
`orderStatus`, `paymentStatus`; `receipt.simulation` là `true`. Đừng chụp Request Headers/Cookie
hoặc phần `contact`. Reload rồi xem **GET `/api/shopping/me`** hoặc **GET `/api/lifecycle/state`**
vẫn có đúng mã đơn là bằng chứng đọc lại từ backend, mạnh hơn chỉ thấy thông báo thành công.

**Bằng chứng SQLite local:** mở terminal tại thư mục gốc, thay `PR-MA-THAT` bằng mã vừa tạo:

```powershell
.\backend\.venv\Scripts\python.exe -X utf8 scripts\report_evidence.py --order PR-MA-THAT
```

Nếu backend dùng DB khác, thêm `--database "đường-dẫn-file.sqlite3"`. Script mở database
read-only, chỉ in trường đơn hàng cần cho báo cáo, không in thông tin nhận hàng.

**Chú thích gợi ý:** “Giao diện ghi nhận đơn đặt trước sau checkout mô phỏng; đơn được lưu
trên backend và đọc lại theo tài khoản khách hàng. Không phát sinh thanh toán tiền thật.”

## Hình 6.4 – Hiện thực quản lý sản xuất

**Ưu tiên Partner:** đăng nhập `partner@preora.demo` → **Tiến độ** (`#partner-production`).
Hoặc Seller → **Sản xuất** (`#seller-production`).

1. Chọn một lệnh được phân công, bấm thẻ/mã lệnh để mở **Chi tiết lệnh …**.
   URL dạng `#partner-production?request=<mã lệnh>` (Seller tương tự).
2. Nếu đang chờ, Partner mở **Yêu cầu sản xuất** (`#partner-requests`), chọn lệnh và tiếp nhận;
   sau đó vào **Tiến độ** để bắt đầu sản xuất. Không bỏ qua bước tiếp nhận.
3. Khi lệnh **Đang sản xuất**, dùng form cập nhật sản lượng/tiến độ với một giá trị hợp lệ,
   ghi chú rồi lưu. Không tăng lên 100% chỉ để chụp hình nếu muốn giữ tình huống đang sản xuất.
4. Chụp khung chi tiết gồm **mã lệnh, chiến dịch, trạng thái, số lượng, Người bán, Đối tác,
   Cập nhật gần nhất**, thanh **Tiến độ xử lý lệnh** và **Sản lượng đã hoàn thành**.
   Chụp thêm lịch sử mốc thời gian nếu nằm dưới màn hình.
5. Hai thanh có ý nghĩa khác nhau: tiếp nhận tăng tiến độ quy trình, chưa đồng nghĩa đã
   sản xuất được hàng. Đừng gọi phần trăm quy trình là tỷ lệ sản lượng hoàn thành.

Nếu danh sách trống: Seller chọn chiến dịch **Thành công** của mình, tạo phương án/lệnh
sản xuất và giao đúng Partner. Có thể cần Admin duyệt/đối chiếu theo luồng hiện có.
Không sửa trực tiếp database hoặc cho Partner truy cập lệnh của người khác để tạo ảnh.

**Chú thích gợi ý:** “Chi tiết lệnh sản xuất với trạng thái, tiến độ và lịch sử cập nhật
theo tài khoản đối tác được phân công. Tình huống dùng dữ liệu demo; chưa kết nối nhà máy thực.”

## Hình 6.5 – Hiện thực huấn luyện AI

**Đường đi:** Admin → **Huấn luyện AI** (`#admin-ai-training`).

1. Trong **Lịch sử phiên huấn luyện**, bấm phiên **Hoàn tất** của chiến dịch muốn minh họa.
   Hãy ghi lại campaign ID; Hình 6.6 phải dùng chính chiến dịch đó và đúng tài khoản Seller sở hữu.
2. Nếu chưa có phiên: chọn chiến dịch đang chạy, chọn model, chọn nguồn dữ liệu thực sự có;
   kiểm tra lịch sử ngày và xác nhận trước khi bấm **Bắt đầu huấn luyện & dự báo**.
3. Muốn minh họa ba đầu ra, chọn chế độ campaign demo hoặc lịch sử campaign đúng định dạng.
   UCI retail là tác vụ khác, không lấy metric 7 ngày rồi gọi là metric cuối chiến dịch.
4. Chụp **2. Tiến độ huấn luyện** có **Hoàn tất, 100%, model, thời điểm bắt đầu**, kèm vùng
   nguồn dữ liệu của **3. Kết quả**. Nếu không vừa, tách 6.5a (job) và 6.5b (nguồn + metric).
5. Giữ nhãn **DEMO — TRAIN TRÊN DỮ LIỆU MÔ PHỎNG** nếu có. Với CSV, ghi đúng xuất xứ;
   upload CSV không tự chứng minh rằng dữ liệu là dữ liệu vận hành thực.
6. Metric thực nằm trong **Chất lượng dự báo cuối kỳ · tập test** (MAE/RMSE/WAPE, baseline)
   và **Chất lượng xác suất đạt MOQ · tập test**. Không tự thay số để hình đẹp hơn.

API bổ sung: F12 → Network → **GET `/api/admin/ai-training/<job-id>`**; chọn Response,
giữ `id`, `status`, `request.modelAlgorithm`, `request.mode`, `result.provenance`, `result.metrics`.
Hoặc từ thư mục gốc:

```powershell
.\backend\.venv\Scripts\python.exe -X utf8 scripts\report_evidence.py --job ID-JOB-THAT
```

File đang mở `ai-service/training/reports/TRAINING_REPORT.md` là **thực nghiệm offline**.
Nó không thay thế bằng chứng job web đã chạy; metric offline không tự xuất hiện trong dashboard.

**Chú thích gợi ý:** “Phiên huấn luyện [model] hoàn tất trên [nguồn], metric được đánh giá
trên tập test của nguồn này; kết quả được lưu kèm phiên bản mô hình.” Thêm “dữ liệu mô phỏng” nếu đúng.

## Hình 6.6 – Kết quả dự báo nhu cầu

**Đường đi xem bản lưu:** Seller → **Khả năng thành công** (`#seller-success`) → chọn đúng
chiến dịch đã train ở Hình 6.5 → **Cập nhật kết quả**.
Menu **Dự báo AI** (`#seller-ai`) hiện mở cả workspace huấn luyện/dự báo cho Seller;
có thể chọn job hoàn tất ở đây, nhưng trang bản lưu gọn hơn cho hình kết quả.

1. Admin và Seller phải ở cùng backend. Chiến dịch phải thuộc Seller đang đăng nhập.
   `seller@preora.demo` không được xem kết quả của `seller.b@preora.demo`.
2. Chụp header **3. Kết quả Demand Forecasting** gồm product/campaign ID, **Snapshot**,
   model version/model, nhãn nguồn; ba thẻ **Nhu cầu cuối kỳ dự kiến**, **Xác suất đạt MOQ**,
   **Khoảng sản xuất đề xuất**. Khoảng tham khảo nhu cầu nằm trong thẻ đầu.
3. Nếu cần thời điểm chạy chính xác, thêm ảnh Response endpoint
   **GET `/api/ai/campaigns/<campaign-id>/latest`** hoặc job JSON với timestamp.
   Snapshot date là mốc dữ liệu đầu vào, không phải lúc bấm dự báo.
4. Nếu có cảnh báo snapshot thay đổi, giữ cảnh báo trong ảnh hoặc train lại trước khi chụp;
   không trình bày bản lưu cũ như dự báo dựa trên số đơn hiện tại.
5. Biểu đồ đường nối chỉ minh họa từ hiện tại đến dự báo cuối kỳ, không phải dự báo nhu cầu
   từng ngày. Giữ tên trục và nhãn đơn vị nếu chụp biểu đồ.

Không thấy kết quả: kiểm tra campaign ID/chủ sở hữu, trạng thái job succeeded, nguồn dữ liệu;
Render Free có thể đã mất job sau restart. Không suy từ artifact offline rằng web phải có kết quả.

**Chú thích gợi ý:** “Bản dự báo đã lưu cho chiến dịch … tại snapshot …, sử dụng model …
huấn luyện trên …; khoảng sản xuất là khuyến nghị theo quy tắc/năng lực, hỗ trợ người bán quyết định.”

## Hình 6.7 – Kết quả kiểm thử Backend

Mở terminal PowerShell tại **backend**, dùng đúng virtualenv:

```powershell
cd D:\PREORA-Monorepo-Starter\PREORA\backend
.\.venv\Scripts\python.exe -m pytest tests -q
```

Nếu đã activate venv, `python -m pytest tests -q` tương đương. Chụp dòng lệnh, tiến độ và
phần tổng kết thực tế. Giữ failed/skipped/warnings nếu có; không dùng ảnh minh họa trên web làm
bằng chứng. Khi sửa lỗi và chạy lại, dùng kết quả lần cuối và mô tả lỗi đã sửa nếu cần.

**Chú thích:** “Kết quả thực thi bộ kiểm thử backend bằng pytest trên môi trường local.”
Ghi đúng số passed/failed/skipped được in, không mặc định một con số trong hướng dẫn.

Lần kiểm tra ngày 28/11/2026 sau khi thêm chính sách: **125 passed, 1 warning**.
Đã sửa fixture checkout để lấy ngày nằm trong khoảng của catalogue cập nhật, thay mốc
tháng 10 cố định. Không đổi ngày/quy tắc nhận đơn trong hệ thống thật. Hãy chạy lại để có
ảnh terminal trên máy bạn; số test có thể đổi khi code được cập nhật tiếp.

## Hình 6.8 – Kết quả kiểm tra Frontend

Mở terminal khác tại **frontend**:

```powershell
cd D:\PREORA-Monorepo-Starter\PREORA\frontend
npm.cmd run build
```

Windows PowerShell có thể chặn `npm.ps1`; `npm.cmd` gọi cùng npm mà không đổi execution policy.
Chụp dòng script **tsc --noEmit && vite build**, số modules, danh sách asset và **built in …**;
giữ warning bundle nếu có. Lệnh phải kết thúc thành công. Build chỉ chứng minh TypeScript và
đóng gói frontend, không thay thế test chức năng, trình duyệt hoặc hiệu năng.

Lần kiểm tra 28/11/2026: build thành công, 108 modules; có cảnh báo chunk lớn hơn 500 kB.
Kiểm tra trực quan trang chính sách bằng trình duyệt chưa thực hiện được do công cụ khởi động lỗi.

## Chụp thêm chức năng chính sách mới

- Admin → **Quản lý chính sách** (`#admin-policies`): Thêm chính sách → điền trường có * →
  Lưu. Chọn Chỉnh sửa hoặc Xóa chính sách → Xác nhận xóa. Lịch sử phiên bản giữ bản cũ.
- Customer/Seller → **Chính sách & Góp ý** (`#customer-policies`, `#seller-policies`):
  chọn chính sách công bố → nhập ít nhất 10 ký tự → Gửi góp ý.
- Admin vào cùng chính sách: xem người gửi, phiên bản, thời gian; chọn trạng thái, nhập phản hồi
  rồi Lưu phản hồi. Customer/Seller mở lại để thấy phản hồi. Góp ý không công khai cho tài khoản khác.
- Khách chưa đăng nhập vẫn xem chính sách qua `#policies`, `#terms`, `#privacy`; không được gửi góp ý.
- Chính sách bản nháp/đã xóa không hiện công khai; xóa mềm giữ lịch sử và góp ý cho Admin.
- Đây là quản lý nội dung: sửa văn bản không tự thay điều kiện hoàn tiền/checkout hoặc cập nhật
  lại phiên bản consent của những tài khoản đã đăng ký trước đó.
