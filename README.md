# Chungkhoan247

Website chạy local, tổng hợp thông tin từng mã cổ phiếu HOSE/HNX/UPCoM và đưa ra nhận định BUY / THEO DÕI / SELL cho ngắn hạn và dài hạn bằng chấm điểm theo luật.

## Chạy

```powershell
cd E:\bot\bot_2\vnstock-web
npm run dev        # http://localhost:3210
npm run scan -- VN30   # hoặc HOSE / ALL: chấm điểm hàng loạt cho trang chủ và Bộ lọc
npm test           # test chỉ báo và chấm điểm
```

npm cache để ở `E:\npm-cache` (theo `.npmrc`). Dữ liệu cache và điểm số nằm trong `data/cache.db` (SQLite có sẵn trong Node).

## Deploy lên Railway

Chạy 24/7 trên Railway bằng `Dockerfile` + `railway.json` (Node 24, `next start`).

1. Đẩy thư mục này lên một repo GitHub (private).
2. railway.com → New Project → Deploy from GitHub repo → chọn repo.
3. Trong service: **Settings → Region** chọn Southeast Asia (Singapore). **Volumes → New Volume**, mount path `/data`.
4. **Settings → Networking → Generate Domain** để có link `*.up.railway.app`.
5. (Tuỳ chọn) **Variables**: `SCAN_TOKEN=<chuỗi bí mật>` để tự kích hoạt quét qua `curl -X POST -H "x-scan-token: ..." https://<domain>/api/scan -d {set:ALL}`.

Khi chạy trên server (`AUTO_SCAN=1`, đặt sẵn trong Dockerfile): lần đầu deploy với volume trống sẽ tự quét toàn thị trường (~35 phút), sau đó tự quét lại mỗi ngày giao dịch sau 16:00 giờ Việt Nam. Cache lưu nén gzip trong `/data/cache.db` (~60 MB cho toàn thị trường). Người truy cập qua link không bấm quét được.

## Dữ liệu

API công khai, không chính thức của VNDirect (`api-finfo.vndirect.com.vn`, `dchart-api.vndirect.com.vn`): giá OHLCV đã điều chỉnh, chỉ số tài chính, BCTC theo quý, khối ngoại, tự doanh, tin tức, sự kiện, phân ngành. API của TCBS đã ngừng (404) nên chưa có nguồn dự phòng. Nếu VNDirect lỗi, web dùng dữ liệu cũ trong cache.

## Tin tức (`src/lib/news.ts`)

- Trang chủ có mục **Tin chứng khoán trong ngày**, trang **Tin tức** (`/tin-tuc`) lọc theo nhóm, ngày, nguồn, mã; trang chi tiết `/tin-tuc/[id]`.
- Nguồn: RSS của CafeF, Vietstock, VnEconomy (tiêu đề, tóm tắt, ảnh, link bài gốc) và VNDirect (nhận định, báo cáo, công bố thông tin, tin doanh nghiệp: có toàn văn, đã lọc HTML an toàn).
- Mỗi nguồn được cache 2 phút; trình duyệt tự tải lại mỗi 60 giây và đánh dấu tin MỚI. Mã cổ phiếu được nhận diện từ tiêu đề/nội dung và gắn tín hiệu từ lần quét gần nhất.

## Chấm điểm (`src/lib/scoring`)

Thang −100…+100. ≥ +40: BUY, ≤ −40: SELL. Tiêu chí thiếu dữ liệu sẽ bị bỏ ra và điểm được quy đổi lại theo phần còn lại.

- **Ngắn hạn** (`short.ts`): giá so với MA20/MA50, độ dốc MA20, RSI14, MACD histogram, vị trí Bollinger, khối lượng đột biến, breakout 20 phiên, khối ngoại ròng 10 phiên. Kế hoạch tham khảo: cắt lỗ −2 ATR, mục tiêu +4 ATR.
- **Dài hạn** (`long.ts`): P/E và P/B so với trung vị 5 năm của chính mã đó, P/E so với trung vị ngành (cần đã quét), ROE, tăng trưởng EPS và LNST 4 quý, nợ/vốn chủ (trừ ngân hàng), MA200, tỷ suất cổ tức.
- **Backtest** (`backtest.ts`): chạy lại luật ngắn hạn trên ~5 năm của từng mã, đo tỷ lệ đúng sau 10/20 phiên.

Công cụ tham khảo, không phải khuyến nghị đầu tư.
