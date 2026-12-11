# Trí Cao – Quản lý lệnh sản xuất

Web quản lý lệnh sản xuất Trí Cao, đọc/ghi trực tiếp Google Sheet **TriCaoMasterData** qua Google Sheets API (service account).
Một project Vercel phục vụ 2 giao diện tách biệt:

| Đường dẫn | Dành cho | Ghi chú |
|---|---|---|
| `/` | Máy tính | Báo cáo đầy đủ, sửa/xoá, duyệt, quản lý tài khoản, nhật ký |
| `/m/` | Điện thoại | Ứng dụng PWA – cài lên màn hình chính, xem lệnh/phiếu/sản lượng, đề xuất & duyệt |

## Tách máy tính / điện thoại

1. **Vercel redirect theo User-Agent** (`vercel.json`): điện thoại mở `/` bị chuyển sang `/m/`, máy tính mở `/m/` bị chuyển về `/`.
2. **Phiên đăng nhập gắn nền tảng**: cookie riêng `tc_pc` / `tc_m`, API kiểm tra header `X-TC-App` khớp thiết bị.
3. **Quyền nền tảng theo tài khoản**: `pc` (chỉ máy tính), `mobile` (chỉ điện thoại), `ca_hai`.
4. Quản lý tài khoản và nhật ký chỉ làm được trên máy tính.

## Phân quyền & xác nhận 2 bước

| Vai trò | Quyền |
|---|---|
| `xem` | Chỉ xem |
| `de_xuat` | + Tạo yêu cầu sửa / xoá, huỷ yêu cầu của mình |
| `duyet` | + Duyệt / từ chối yêu cầu **của người khác** |
| `admin` | + Quản lý tài khoản, xem nhật ký, khôi phục dữ liệu đã xoá |

Quy trình:
1. **Bước 1 – Người đề xuất** tạo yêu cầu (sửa: chỉ gửi các ô thay đổi kèm giá trị cũ; xoá: bắt buộc lý do).
2. **Bước 2 – Tài khoản duyệt khác** xác nhận. Người đề xuất **không thể tự duyệt** (kể cả admin). Xoá phải gõ lại đúng mã lệnh/phiếu.
3. Khi duyệt, hệ thống kiểm tra dữ liệu chưa bị ai sửa từ lúc đề xuất, kiểm tra lại đúng dòng trên sheet, rồi ghi **một lần nguyên tử** (batchUpdate).
4. Xoá lệnh = xoá dây chuyền: dòng LSX + các phiếu + chi tiết (+ lượt ghi sản lượng nếu chọn). Lệnh đã có sản lượng thì mặc định bị chặn – khuyến nghị đổi trạng thái thành "Huỷ".
5. Mọi dòng bị xoá được sao lưu vào `_Thung_Rac`; admin bấm **Khôi phục** để thêm lại.

Có thể cho phép sửa không cần duyệt bằng biến môi trường `SUA_CAN_DUYET=0` (xoá luôn cần duyệt).

## Sheet phụ (tự tạo, không đụng cấu trúc sheet gốc)

| Sheet | Nội dung |
|---|---|
| `_Tai_Khoan` (ẩn) | Tài khoản, vai trò, nền tảng, mật khẩu (băm scrypt) |
| `_Yeu_Cau` | Các yêu cầu sửa/xoá và kết quả duyệt |
| `_Thung_Rac` (ẩn) | Bản sao các dòng đã xoá |
| `_Nhat_Ky` | Nhật ký đăng nhập, đề xuất, duyệt, khôi phục, đổi tài khoản |

## Sản phẩm, BOM & tạo lệnh sản xuất từ BOM (chỉ máy tính)

Hai tab mới trên trang máy tính: **Sản phẩm & BOM** và **Tạo lệnh SX từ BOM**. API `/api/bom`, `/api/lenh` từ chối mọi lời gọi từ ứng dụng điện thoại.

### Quyền chức năng (gán từng tài khoản ở tab Tài khoản, quản trị có tất cả)

| Quyền | Cho phép |
|---|---|
| `bom_up` | Upload BOM Excel, tạo sản phẩm |
| `bom_sua` | Sửa BOM, sửa thông tin sản phẩm |
| `bom_duyet` | Duyệt / từ chối BOM |
| `lsx_tao` | Tạo lệnh SX từ BOM (xem trước → gửi duyệt) |
| `lsx_duyet` | Phê duyệt / từ chối lệnh SX từ BOM |

Người upload/sửa BOM và người tạo lệnh **không được tự duyệt**. Quyền lưu ở cột `Quyen` của `_Tai_Khoan` (tự thêm khi chạy lần đầu).

### BOM

1. **Upload**: chọn file `.xlsx` có sheet `QUY TRINH SAN XUAT` (mẫu BOM_V04xx). File được đọc ngay trên trình duyệt; cột được nhận theo tiêu đề
   (Mã SP, Mã cụm, Mã phụ kiện, Tên chi tiết, Qui cách thành phẩm Dài/Rộng/dày/SLCT, Vật liệu, các cột công đoạn + ghi chú).
   Ô công đoạn ghi số thứ tự; `1-3` = làm ở bước 1 và 3 (kể cả khi Excel tự đổi thành ngày). Dòng có Mã phụ kiện là chi tiết, dòng chỉ có Mã cụm là tiêu đề cụm.
2. Mỗi lần upload tạo **phiên bản** `MãSP-PBnn` ở trạng thái **Chờ duyệt**. Khi duyệt, bản đó thành **hiện hành**, bản đã duyệt trước chuyển "Đã thay thế".
3. **Sửa**: chỉ sửa phiên bản mới nhất. Nếu phiên bản đã nằm trong lệnh sản xuất (đã tạo hoặc đang chờ duyệt) → hệ thống **tự sao chép thành phiên bản cao hơn** rồi sửa trên bản mới;
   nếu chưa dùng → sửa tại chỗ. Cả hai trường hợp đều quay về **Chờ duyệt**.
   Quy trình công đoạn trên màn hình sửa là **11 cột CD1–CD11** (giống `Phieu_San_Xuat`), mỗi ô chọn từ danh mục công đoạn, ô không dùng để trống.
   Công đoạn lặp (cắt ván, dán biên 2 lần…) chọn lại cùng tên: màn hình tự hiện `CẮT VÁN 2`, nhưng khi lưu vẫn ghi tên gốc (`CẮT VÁN > … > CẮT VÁN`) – số chỉ được gắn khi tạo phiếu.
4. **Dung sai Dài / Rộng** (cột `DS_Dai`, `DS_Rong` của `BOM_Chi_Tiet`, tự thêm): đọc từ file Excel nếu có cột tiêu đề chứa "D SAI"/"DUNG SAI"
   (không ghi rõ dài/rộng thì theo cột đứng ngay trước), hoặc nhập ở màn hình Sửa BOM (`1` = ±1 mm, hoặc `+0/-1`).
   Chi tiết sản xuất chưa có dung sai được tô vàng, danh sách sản phẩm/phiên bản báo "N CT thiếu dung sai" (chỉ cảnh báo, không chặn duyệt).
5. **Duyệt BOM**: máy chủ kiểm tra lại nội dung phiên bản; nếu còn lỗi (thiếu kích thước, vật liệu, độ dày, công đoạn sai…) thì **ẩn nút Duyệt**,
   hiện danh sách lỗi và yêu cầu **sửa BOM** (hoặc từ chối). Máy chủ cũng từ chối duyệt BOM còn lỗi.

### Lệnh sản xuất từ BOM

1. Nhập số LSX (gợi ý `MOyymmNN-HT`), tên, ngày cấp, người cấp, hạn; chọn sản phẩm (BOM hiện hành) + số bộ → **Xem trước**.
   Ô **🔍 Tìm sản phẩm** lọc theo mã / tên / màu / quy cách / mã BOM (không cần dấu), bấm kết quả hoặc Enter để thêm dòng.
2. Phiếu gộp các chi tiết cùng **tên + vật liệu + độ dày + quy trình công đoạn**; mỗi sản phẩm là 1 dòng (`Nhãn = MãSP - Tên chi tiết`, `Tổng SL = SLCT × số bộ`).
   Vật liệu phiếu = `VẬT LIỆU <dày>mm`; công đoạn lặp được đánh số (`CẮT VÁN 2`); tối đa 11 công đoạn (CD1–CD11).
3. **Xác nhận & gửi duyệt** → lưu ở `_LSX_De_Xuat`. Người có quyền `lsx_duyet` (khác người tạo) xem lại bản tính lại từ BOM và **phê duyệt** →
   ghi `LSX`, `Phieu_San_Xuat`, `Chi_Tiet_PSX`, `LSX_BOM` trong **một lần ghi nguyên tử**. Nếu BOM bị đổi sau khi đề xuất (so dấu vân tay nội dung) thì không cho duyệt.
   Bản tính lại có lỗi (vd. chi tiết trong BOM thiếu Dài/Rộng/độ dày/vật liệu) → **ẩn nút Phê duyệt**, báo phải sửa BOM rồi lập đề xuất mới.
   Nếu sheet `Chi_Tiet_PSX` có cột `Dung_Sai_Dai` / `Dung_Sai_Rong` thì dung sai được ghi vào đó (hệ thống không tự thêm cột vào sheet gốc).

### Biến thể (màu)

Cùng 1 mã sản phẩm có thể có nhiều **biến thể** (cột `Bien_The`, vd. 6626 / 6628 / S3003-1), mỗi biến thể có BOM hiện hành riêng, **song song**.
Duyệt bản mới chỉ thay thế bản cũ cùng biến thể. Tạo màu mới: Sửa/Sao chép một phiên bản và đổi tên biến thể (vẫn phải duyệt). Khi tạo lệnh chọn sản phẩm theo biến thể.

### Sản phẩm & đồng bộ trong lệnh

Mở 1 lệnh ở tab *Tình trạng lệnh sản xuất*: hiện **Sản phẩm trong lệnh** (mã, tên, BOM/biến thể, số bộ, số bộ đã đồng bộ, chi tiết chậm nhất) rồi mới tới danh sách phiếu.
Bấm vào 1 sản phẩm để xem từng chi tiết đủ cho bao nhiêu bộ.
- Sản phẩm của 1 dòng chi tiết = phần trước `" - "` trong Nhãn; số bộ lấy từ `LSX_BOM` (nếu chưa liên kết thì = Tổng SL ÷ SL/bộ).
- **Bộ đồng bộ** = min trên các chi tiết của sản phẩm: ⌊ số đã xong ở **công đoạn cuối** của phiếu ÷ SL/bộ ⌋.

### In phiếu sản xuất (máy tính)

Tab *Tình trạng lệnh sản xuất* → mở lệnh → nút **🖨** ở từng phiếu, **🖨 In tất cả phiếu** của lệnh, hoặc **🖨 In phiếu** trong cửa sổ chi tiết phiếu.
**In nhiều phiếu một lần**: tích ô ☐ ở đầu lệnh (chọn mọi phiếu của lệnh) hoặc từng phiếu – có thể chọn ở nhiều lệnh – rồi bấm **🖨 In các phiếu đã chọn** trên thanh nổi.
Bố cục theo mẫu phiếu Excel cũ, mỗi phiếu 1 trang A4 ngang:
- Đầu phiếu: PHIẾU SẢN XUẤT · **Ngày in** (thời điểm bấm in) / tên chi tiết · Mã phiếu.
- Bảng: # · Dài · D SAI · Rộng · D SAI · HOÀN THÀNH · SL · Vật liệu · Thớ gỗ · Nhãn · Cái/Bộ · SL PO.
  D SAI = dung sai (cột `Dung_Sai_*` của chi tiết nếu có, không thì lấy từ dòng BOM cùng tên + kích thước); HOÀN THÀNH để trống ghi tay; Thớ gỗ mặc định 1; SL PO = SL ÷ Cái/Bộ.
- **QUY TRÌNH SẢN XUẤT**: 12 công đoạn chuẩn kèm thứ tự (công đoạn lặp in "1 . 4") và ghi chú công đoạn lấy từ BOM (nếu lệnh đã liên kết BOM).
- **Mã QR** chứa mã phiếu. Thư viện QR (qrcode-generator 1.4.4, MIT) được nạp từ jsDelivr, có khoá phiên bản và kiểm tra toàn vẹn (SRI);
  nếu mất mạng thì phiếu vẫn in, chỉ ô QR để trống.

Trang in được dựng trong khung ẩn rồi mở hộp thoại in của trình duyệt (có xem trước, chọn máy in hoặc "Lưu thành PDF").

### Sắp xếp & lọc (máy tính)

- Danh sách lệnh: bấm tiêu đề cột để sắp xếp (tăng → giảm → bỏ); lọc theo trạng thái, người cấp, khoảng ngày cấp, trễ hạn, ẩn hoàn thành/huỷ.
- Phiếu trong lệnh: lọc theo tiến độ (chưa bắt đầu / đang làm dở / đã xong) và **công đoạn đang làm**; bấm tiêu đề cột để sắp xếp.
- Các bảng khác (sản phẩm, phiên bản BOM, đề xuất lệnh, yêu cầu, tài khoản, nhật ký, bảng trong khung chi tiết): bấm tiêu đề cột để sắp xếp.
- Báo cáo sản lượng: cột công đoạn bắt đầu bằng **CNC, CẮT VÁN, BỊ LIỆU** (hằng `CD_DAU` trong `public/shared/core.js`), sau đó theo thứ tự sheet `Cong_Doan`.

### Theo dõi chi tiết trên điện thoại

Mở 1 lệnh → tab **Chi tiết**: mỗi chi tiết (nhóm theo sản phẩm) hiện **đang ở công đoạn nào** (công đoạn đầu tiên chưa làm đủ), đã làm bao nhiêu,
còn bao nhiêu chi tiết có sẵn từ công đoạn trước, và chuỗi công đoạn tô màu (xong / đang làm). Chi tiết chậm nhất đứng đầu.
Bấm vào số đếm theo công đoạn để lọc (vd. mọi chi tiết đang kẹt ở DÁN BIÊN). Tab **Phiếu** lọc chưa xong/đã xong và sắp xếp theo tiến độ.
Danh sách lệnh có thêm bộ lọc *Hoàn thành* và sắp xếp (mới nhất, hạn gần nhất, tiến độ…).

### Bổ sung sản lượng đủ 100% (quản trị, máy tính)

Tab *Tình trạng lệnh sản xuất* → **✔ Bổ sung sản lượng 100%** → nhập số lệnh (gõ `MO261002` khớp cả `MO261002-HT`; nếu đang chọn phiếu thì tự điền lệnh của các phiếu đó),
chọn **ngày ghi** → **Xem trước** → **Ghi vào Google Sheet**. Mỗi dòng chi tiết của phiếu (trừ phiếu Huỷ) được ghi thêm phần còn thiếu ở từng công đoạn vào `Ghi_San_Luong`
(ghi chú `[Bổ sung 100%]`, 1 lần ghi), dòng đã đủ thì bỏ qua – chạy lại không ghi trùng. Tuỳ chọn đổi trạng thái lệnh + phiếu thành *Hoàn thành*.
Lượt bổ sung được tính vào báo cáo sản lượng của ngày ghi đã chọn.

### Quét mã & nhập sản lượng (điện thoại)

Tab **📷 Quét nhập** trên ứng dụng điện thoại → quét QR trên phiếu in (hoặc gõ mã phiếu) → chọn công đoạn → nhập số lượng từng dòng → **Lưu**.
Cũng mở được từ màn hình phiếu (nút **✍ Nhập sản lượng**). API `/api/sanluong`, ghi vào `Ghi_San_Luong` (cùng định dạng cột và thời gian với dữ liệu cũ).
- Bộ đọc QR: `BarcodeDetector` có sẵn (Android Chrome); iPhone dùng **jsQR 1.4.0** (Apache-2.0) nạp từ jsDelivr, khoá phiên bản + SRI.
  Camera cần HTTPS và quyền camera; không có camera thì nhập mã tay.
- **Phân quyền theo công đoạn**: tab Tài khoản (máy tính) → mục *Công đoạn được nhập sản lượng* (lưu ở cột `Cong_Doan_Nhap` của `_Tai_Khoan`).
  Quyền theo tên gốc: được *CẮT VÁN* thì nhập được cả *CẮT VÁN 2, 3*. "Tất cả công đoạn" = `*`. Quản trị nhập được mọi công đoạn.
  Có gợi ý theo cột `Nguoi_Phu_Trach` của sheet `Cong_Doan`. Vai trò (xem/đề xuất/duyệt) không ảnh hưởng quyền nhập.
- **Nhảy cóc công đoạn**: khi ghi N chi tiết ở công đoạn k, mọi công đoạn đứng trước trên phiếu phải có ít nhất (đã có ở k + N).
  Nếu thiếu, ứng dụng cảnh báo từng công đoạn/dòng thiếu bao nhiêu và **bắt xác nhận nhập bù**; xác nhận thì hệ thống ghi thêm
  các lượt bù (ghi chú `[Nhập bù] khi ghi …`, người cập nhật là người xác nhận) cùng lượt chính trong **một lần ghi**.
- **Vượt tổng SL** của dòng: cảnh báo và bắt xác nhận (ghi chú `[Vượt tổng SL]`). Phiếu *Huỷ*/*Hoàn thành* không nhận sản lượng.
- Máy chủ luôn kiểm tra lại quyền, dòng thuộc phiếu, số nguyên dương, nhảy cóc, vượt tổng – không phụ thuộc vào ứng dụng.

### Tổng hợp từ lệnh cũ (quản trị, chạy 1 lần sau khi deploy)

Tab *Sản phẩm & BOM* → **⇪ Tổng hợp từ lệnh cũ**: suy ngược sản phẩm, phiên bản BOM, biến thể (từ tên lệnh `MLM6626`…) và liên kết `LSX_BOM` từ các lệnh đã có;
xem trước rồi mới ghi (1 lần ghi nguyên tử). Bỏ qua lệnh Huỷ và lệnh đã liên kết – chạy lại không trùng. Không sửa dữ liệu lệnh gốc.
Các BOM tạo ra được đánh dấu đã duyệt bởi quản trị chạy tổng hợp. Dòng thiếu Dài/Rộng/Dày được giữ nguyên và báo trong phần lưu ý.

| Sheet mới | Nội dung |
|---|---|
| `San_Pham` | Mã, tên, quy cách, trạng thái sản phẩm |
| `BOM_Phien_Ban` | Phiên bản BOM, trạng thái, người gửi/duyệt, dấu vân tay nội dung |
| `BOM_Chi_Tiet` | Dòng BOM của từng phiên bản (quy trình dạng `A > B > C`) |
| `_LSX_De_Xuat` | Đề xuất lệnh chờ phê duyệt |
| `LSX_BOM` | Lệnh nào dùng phiên bản BOM nào (để khoá sửa) |

## Biến môi trường (Vercel → Settings → Environment Variables)

| Tên | Giá trị |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Nội dung file JSON service account (JSON thô hoặc base64). **Không commit file key vào git.** |
| `SESSION_SECRET` | Chuỗi ngẫu nhiên ≥ 32 ký tự để ký phiên đăng nhập |
| `SETUP_KEY` | Mã dùng 1 lần để tạo quản trị viên đầu tiên (có thể xoá sau khi khởi tạo) |
| `SHEET_ID` | (Tuỳ chọn) ID Google Sheet, mặc định TriCaoMasterData |
| `SUA_CAN_DUYET` | (Tuỳ chọn) `0` = sửa không cần duyệt |

Service account `vercel-sheets@woodmind-sheets.iam.gserviceaccount.com` phải được chia sẻ quyền **Người chỉnh sửa** trên file Google Sheet.
Sheet **không cần** chia sẻ công khai nữa (trang cũ đọc qua link công khai).

## Khởi tạo lần đầu

1. Mở trang máy tính → màn hình "Khởi tạo hệ thống" → nhập `SETUP_KEY`, họ tên, email, mật khẩu → thành quản trị viên.
2. Tab **Tài khoản** → thêm tài khoản cho từng người (nên dùng đúng email trong sheet `Nguoi_Dung`), chọn vai trò và nền tảng.
3. Cần ít nhất 2 người có quyền duyệt/quản trị để duyệt chéo được.

## Cài ứng dụng điện thoại

- **Android (Chrome)**: mở `https://<tên-miền>/m/` → menu ⋮ → *Cài đặt ứng dụng*, hoặc tab **Tôi** → *Cài ứng dụng*.
- **iPhone (Safari)**: mở `/m/` → nút Chia sẻ → *Thêm vào MH chính*.

## Cấu trúc

```
api/            Vercel Functions (Node, không phụ thuộc thư viện ngoài)
  _lib/google.js   Google Sheets API + JWT service account, tự thử lại khi vượt hạn mức
  _lib/store.js    Sheet phụ, tài khoản, phiên, phân quyền, nhật ký
  _lib/lsx.js      Sửa / xoá dây chuyền / khôi phục
  _lib/bom.js      Sản phẩm, phiên bản BOM, gộp phiếu, ghi lệnh từ BOM
  auth.js data.js requests.js accounts.js bom.js lenh.js sanluong.js
public/
  index.html pc.js     Trang máy tính
  bom.js xlsx-lite.js  Tab Sản phẩm & BOM, Tạo lệnh SX từ BOM; đọc file Excel trên trình duyệt
  print.js             In phiếu sản xuất (bố cục mẫu, mã QR)
  m/                   Ứng dụng điện thoại (PWA: manifest, service worker, icon)
  shared/core.js       Hàm dùng chung, tính tiến độ
```

## Giới hạn cần biết

- Google Sheets API: **60 lượt đọc/phút** cho mỗi service account. API có lưu đệm 15 giây và tự thử lại khi vượt; nếu nhiều người dùng cùng lúc, có thể xin tăng hạn mức trong Google Cloud Console (APIs & Services → Google Sheets API → Quotas).
- Tách thiết bị dựa trên User-Agent: người cố tình giả User-Agent vẫn chỉ dùng được đúng quyền của tài khoản mình.
