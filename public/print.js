/* In phiếu sản xuất (trang máy tính) – bố cục theo mẫu phiếu Excel cũ:
   tiêu đề + ngày nhận / tên chi tiết + mã phiếu → bảng chi tiết → bảng QUY TRÌNH SẢN XUẤT + mã QR.
   Dùng chung M, api, esc, norm, toast của pc.js – nạp SAU pc.js. Tên toàn cục có tiền tố "in". */
'use strict';

/** Thứ tự công đoạn trên phiếu in (giống mẫu). Công đoạn khác (nếu có) được thêm ở cuối. */
const inBUOC = ['BỊ LIỆU', 'CẮT VÁN', 'CNC', 'DÁN BIÊN', 'ĐỊNH HÌNH', 'KHOAN THỦ CÔNG', '6 MẶT', 'KHOAN NGANG', 'MANG CÁ', 'ÉP VÁN', 'UV', 'KHO THÀNH PHẨM'];
const inKD = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D')
  .toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const inGoc = s => inKD(s).replace(/\s+\d+$/, '');          // "CẮT VÁN 2" → "CAT VAN"
const inAlias = { 'KHOAN TC': 'KHOAN THU CONG', 'KHOANG NGANG': 'KHOAN NGANG' };
const inKhoa = s => { const k = inGoc(s); return inAlias[k] || k; };
/** Số in trên phiếu: không dùng dấu phân cách hàng nghìn (1749, không phải 1.749) để khỏi nhầm kích thước */
const inSo = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? '' : String(Math.round(n * 1000) / 1000).replace('.', ','); };

/* ---------- Mã QR (qrcode-generator 1.4.4, MIT – nạp từ CDN, khoá phiên bản + kiểm tra toàn vẹn) ---------- */
let inQRLib = null;
function inNapQR() {
  if (window.qrcode) return Promise.resolve(window.qrcode);
  if (inQRLib) return inQRLib;
  inQRLib = new Promise(ok => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js';
    s.integrity = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k';
    s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.qrcode || null);
    s.onerror = () => { inQRLib = null; ok(null); };
    document.head.appendChild(s);
  });
  return inQRLib;
}
function inQR(lib, text) {
  if (!lib) return '<div class="qr-loi">Không tạo được mã QR (mất kết nối)</div>';
  const q = lib(0, 'M'); q.addData(text); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

/* ---------- Ghi chú công đoạn lấy từ BOM của sản phẩm (nếu lệnh đã liên kết BOM) ---------- */
const inBomCache = {};
async function inGhiChu(p) {
  const out = {};
  const l = M.lsx.find(x => norm(x.So_LSX) === norm(p.Lenh_SX));
  if (!l || !l.sanPham) return out;
  const bomCua = {}; l.sanPham.forEach(s => { if (s.maBOM) bomCua[norm(s.maSP)] = s.maBOM; });
  for (const ln of p.lines) {
    const nh = String(ln.Nhan || ''), i = nh.indexOf(' - ');
    const ma = i > 0 ? bomCua[norm(nh.slice(0, i))] : null;
    if (!ma) continue;
    if (!(ma in inBomCache)) {
      try { inBomCache[ma] = (await api('/api/bom?a=lines&ma=' + encodeURIComponent(ma))).lines; }
      catch (e) { inBomCache[ma] = null; }
    }
    const bl = (inBomCache[ma] || []).find(x => inKD(x.ten) === inKD(nh.slice(i + 3)));
    if (!bl) continue;
    Object.entries(bl.ghiChu || {}).forEach(([k, v]) => { const kk = inKhoa(k); (out[kk] = out[kk] || new Set()).add(String(v).trim()); });
  }
  return out;
}

/* ---------- Dựng 1 phiếu ---------- */
function inHtmlPhieu(p, ghiChu, qrLib) {
  const ten = [...new Set(p.lines.map(ln => { const nh = String(ln.Nhan || ''), i = nh.indexOf(' - '); return (i > 0 ? nh.slice(i + 3) : nh).trim(); }).filter(Boolean))];
  const tieuDe = ten.length <= 2 ? ten.join(' / ') : ten.slice(0, 2).join(' / ') + ' …';
  // Vị trí từng công đoạn: CẮT VÁN ở CD1 và CD4 → "1 . 4"
  const viTri = {}, tenGoc = {};
  for (let i = 1; i <= 11; i++) {
    const v = String(p['CD' + i] || '').trim(); if (!v) continue;
    const k = inKhoa(v); (viTri[k] = viTri[k] || []).push(i);
    if (!tenGoc[k]) tenGoc[k] = v.replace(/\s+\d+$/, '');
  }
  const dsBuoc = inBUOC.map(b => [inKhoa(b), b]).concat(Object.keys(viTri).filter(k => !inBUOC.some(b => inKhoa(b) === k)).map(k => [k, tenGoc[k]]));
  const dong = p.lines.map((ln, i) => {
    const sl1 = parseFloat(String(ln.So_Luong_1_Bo).replace(',', '.')) || 1, tong = parseFloat(String(ln.Tong_So_Luong).replace(',', '.')) || 0;
    return '<tr><td class="c">' + (i + 1) + '</td><td class="c">' + esc(inSo(ln.Dai)) + '</td><td></td><td class="c">' + esc(inSo(ln.Rong)) + '</td><td></td><td></td>' +
      '<td class="c b">' + esc(inSo(tong)) + '</td><td>' + esc(p.Vat_Lieu) + '</td><td class="c">1</td><td>' + esc(ln.Nhan) + '</td>' +
      '<td class="c">' + esc(inSo(sl1)) + '</td><td class="c">' + esc(inSo(tong / sl1)) + '</td></tr>';
  }).join('');
  return '<section class="phieu">' +
    '<div class="dau"><div class="tieu-de">PHIẾU SẢN XUẤT</div><div class="nhan">Ngày nhận phiếu:</div><div class="gt">' + esc(p.Ngay_Nhan_Phieu || '') + '</div>' +
    '<div class="ten-ct">' + esc(tieuDe) + '</div><div class="nhan">Mã phiếu:</div><div class="gt ma">' + esc(p.Ma_PSX) + '</div></div>' +
    '<table class="ct"><colgroup><col style="width:3.5%"><col style="width:6.5%"><col style="width:5%"><col style="width:6.5%"><col style="width:5%"><col style="width:8.5%">' +
    '<col style="width:6%"><col style="width:19%"><col style="width:5.5%"><col><col style="width:6.5%"><col style="width:6.5%"></colgroup>' +
    '<thead><tr><th>#</th><th>Dài</th><th>D SAI</th><th>Rộng</th><th>D SAI</th><th>HOÀN THÀNH</th><th>SL</th><th>Vật Liệu</th><th>Thớ Gỗ</th><th>Nhãn</th><th>Cái / Bộ</th><th>SL PO</th></tr></thead>' +
    '<tbody>' + (dong || '<tr><td colspan="12" class="c">Phiếu chưa có chi tiết</td></tr>') + '</tbody></table>' +
    '<div class="duoi"><table class="qt"><colgroup><col style="width:36%"><col style="width:22%"><col></colgroup>' +
    '<thead><tr><th colspan="3">QUY TRÌNH SẢN XUẤT</th></tr></thead><tbody>' +
    dsBuoc.map(([k, t]) => '<tr' + (viTri[k] ? ' class="co"' : '') + '><td>' + esc(t) + '</td><td class="c b">' + (viTri[k] ? viTri[k].join(' . ') : '') + '</td>' +
      '<td>' + esc(ghiChu[k] ? [...ghiChu[k]].join('; ') : '') + '</td></tr>').join('') +
    '</tbody></table><div class="qr"><div class="qr-hinh">' + inQR(qrLib, p.Ma_PSX) + '</div><div class="qr-ma">' + esc(p.Ma_PSX) + '</div>' +
    '<div class="qr-phu">Lệnh ' + esc(p.Lenh_SX) + '</div></div></div></section>';
}

const inCSS = `
@page{size:A4 landscape;margin:9mm}
*{box-sizing:border-box}
html,body{margin:0;background:#fff;color:#1d2733;font:12.5px/1.35 "Segoe UI",Roboto,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.phieu{page-break-after:always;break-after:page;padding:2px}
.phieu:last-child{page-break-after:auto;break-after:auto}
.dau{display:grid;grid-template-columns:1fr auto 190px;align-items:center;border-bottom:2px solid #8a5a2b;padding-bottom:4px;margin-bottom:8px;row-gap:2px}
.tieu-de{font-size:22px;font-weight:800;letter-spacing:.02em;color:#5e3a19}
.ten-ct{font-size:15px;font-weight:700}
.nhan{font-weight:600;text-align:right;padding-right:12px;color:#444}
.gt{font-weight:700;font-size:14px;text-align:center;border-bottom:1px dotted #b9a48c}
.gt.ma{color:#c62828;letter-spacing:.02em}
table{width:100%;border-collapse:collapse;table-layout:fixed}
th,td{border:1px solid #6b5a48;padding:4px 6px;vertical-align:middle;overflow-wrap:anywhere}
table.ct thead th{background:#ffe09a;font-weight:700;text-align:center;padding:5px 3px;line-height:1.15}
table.ct thead{display:table-header-group}
table.ct tbody tr{break-inside:avoid;page-break-inside:avoid}
table.ct tbody td{height:24px;padding:3px 6px}
table.ct tbody tr:nth-child(even) td{background:#fffaf0}
.c{text-align:center}.b{font-weight:700}
.duoi{display:flex;gap:14px;margin-top:10px;break-inside:avoid;page-break-inside:avoid}
table.qt{width:62%}
table.qt thead th{background:#ffe09a;color:#c62828;font-size:15px;font-weight:800;text-align:center;padding:5px}
table.qt td{height:21px;padding:2px 8px;font-weight:600}
table.qt tr.co td:first-child{background:#fff3d6}
table.qt td:last-child{font-weight:500}
.qr{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid #d8cbbb;border-radius:8px;padding:10px}
.qr-hinh{width:170px;height:170px}.qr-hinh svg{width:100%;height:100%;display:block}
.qr-ma{font-weight:800;font-size:15px;margin-top:8px;letter-spacing:.03em}
.qr-phu{color:#6b7785;font-size:11px;margin-top:2px}
.qr-loi{color:#c62828;font-size:12px;text-align:center;padding-top:80px}
`;

/** In 1 hoặc nhiều phiếu (theo mã). Dựng trang in trong iframe ẩn rồi mở hộp thoại in của trình duyệt (có xem trước). */
async function inPhieu(maList) {
  const ds = (Array.isArray(maList) ? maList : [maList]).map(m => M.psxTheoMa[norm(m)]).filter(Boolean);
  if (!ds.length) { toast('Không tìm thấy phiếu'); return; }
  loading(true, 'Đang chuẩn bị ' + ds.length + ' phiếu để in…');
  try {
    const qrLib = await inNapQR();
    if (!qrLib) toast('Không tải được thư viện mã QR – phiếu vẫn in, phần QR để trống', 5000);
    const html = [];
    for (const p of ds) html.push(inHtmlPhieu(p, await inGhiChu(p), qrLib));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(f);
    const d = f.contentDocument;
    d.open();
    d.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>' + esc(ds.length === 1 ? 'Phiếu ' + ds[0].Ma_PSX : 'Phiếu lệnh ' + ds[0].Lenh_SX) +
      '</title><style>' + inCSS + '</style></head><body>' + html.join('') + '</body></html>');
    d.close();
    await new Promise(r => setTimeout(r, 250));
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(() => f.remove(), 60000);
  } catch (e) { loi(e); }
  finally { loading(false); }
}
/** In tất cả phiếu của 1 lệnh */
function inLenh(so) {
  const l = M.lsx.find(x => x.So_LSX === so);
  if (l && l.psx.length) inPhieu(l.psx.map(p => p.Ma_PSX)); else toast('Lệnh chưa có phiếu');
}
