// /api/sanluong – ghi sản lượng theo phiếu & công đoạn (quét mã phiếu trên điện thoại).
//   POST {a:'kiemTra', maPSX, congDoan, items:[{maDong, sl}]}
//        → { nhayCoc:[{maDong, nhan, buoc, daCo, can, thieu}], vuot:[{maDong, nhan, tong, sau}] }   (không ghi gì)
//   POST {a:'ghi', maPSX, congDoan, items, ghiChu, xacNhanBu, xacNhanVuot}
//        → ghi vào Ghi_San_Luong (1 lần ghi). Nhảy cóc công đoạn: bắt buộc xacNhanBu → hệ thống ghi BÙ phần còn thiếu
//          ở các công đoạn trước (ghi chú "[Nhập bù]"). Vượt tổng SL: bắt buộc xacNhanVuot.
// Quyền: tài khoản phải được cấp công đoạn đang ghi (cột Cong_Doan_Nhap của _Tai_Khoan; quản trị: tất cả).
import crypto from 'node:crypto';
import { handler, body, needMethod, HttpError } from './_lib/http.js';
import { batchGet, append, q } from './_lib/google.js';
import { S, requireUser, toObjects, norm, log, duocNhap, ensureSheets } from './_lib/store.js';

const MAX_CD = 11;
const nc = s => String(s ?? '').normalize('NFC').toUpperCase().replace(/\s+/g, ' ').trim();
const so = v => { const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

/** Thời gian cùng kiểu dữ liệu sẵn có trong sheet: "Thu Dec 03 2026 19:40:05 GMT+0700 (Giờ Đông Dương)" */
function thoiGian() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short', month: 'short', day: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return `${p.weekday} ${p.month} ${p.day} ${p.year} ${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second} GMT+0700 (Giờ Đông Dương)`;
}

/** Đọc phiếu, chi tiết, sản lượng đã ghi; tính số đã xong theo (mã dòng, công đoạn). */
async function napPhieu(maPSX) {
  await ensureSheets();
  const [P, C, G, CD] = await batchGet([q(S.psx), q(S.ct), q(S.gsl), q(S.cd)]);
  const p = toObjects(P).find(r => norm(r.Ma_PSX) === norm(maPSX));
  if (!p) throw new HttpError(404, 'Không tìm thấy phiếu ' + maPSX);
  const steps = [];
  for (let i = 1; i <= MAX_CD; i++) { const v = String(p['CD' + i] ?? '').trim(); if (v && !steps.some(s => nc(s) === nc(v))) steps.push(v); }
  const lines = toObjects(C).filter(r => norm(r.Ma_PSX) === norm(p.Ma_PSX));
  const cdTen = {}; toObjects(CD).forEach(c => { cdTen[norm(c.Ma_CD)] = c.Ten_Cong_Doan; });
  const keys = new Set(lines.map(l => norm(l.Ma_Dong)));
  const done = {};
  toObjects(G).forEach(g => {
    const k = norm(g.Ma_Dong); if (!keys.has(k)) return;
    const cd = nc(cdTen[norm(g.Cong_Doan)] || g.Cong_Doan);
    (done[k] = done[k] || {})[cd] = (done[k][cd] || 0) + so(g.So_Luong);
  });
  const gHead = (G[0] || []).map(x => String(x).trim());
  for (const h of ['ID', 'Ma_Dong', 'Cong_Doan', 'Nguoi_Cap_Nhat', 'Thoi_Gian', 'So_Luong'])
    if (!gHead.includes(h)) throw new HttpError(500, 'Sheet Ghi_San_Luong thiếu cột ' + h);
  return { p, steps, lines, done, gHead };
}

/** Kiểm tra 1 lần ghi: quyền, dữ liệu, nhảy cóc (công đoạn trước ít hơn số sẽ có ở công đoạn này), vượt tổng. */
function phanTich(u, D, congDoan, items) {
  const k = D.steps.findIndex(s => nc(s) === nc(congDoan));
  if (k < 0) throw new HttpError(400, `Công đoạn "${congDoan}" không có trong quy trình của phiếu ${D.p.Ma_PSX}`);
  const buoc = D.steps[k];
  if (!duocNhap(u, buoc)) throw new HttpError(403, `Tài khoản chưa được phân quyền nhập công đoạn ${buoc}`);
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Chưa nhập số lượng nào');
  const gop = new Map();
  for (const it of items) {
    const sl = so(it && it.sl);
    if (!sl) continue;
    if (sl < 0 || !Number.isInteger(sl) || sl > 1e6) throw new HttpError(400, `Số lượng của ${it.maDong} phải là số nguyên dương`);
    const ln = D.lines.find(l => norm(l.Ma_Dong) === norm(it.maDong));
    if (!ln) throw new HttpError(400, `Dòng ${it.maDong} không thuộc phiếu ${D.p.Ma_PSX}`);
    gop.set(ln, (gop.get(ln) || 0) + sl);
  }
  if (!gop.size) throw new HttpError(400, 'Chưa nhập số lượng nào');
  const nhayCoc = [], vuot = [], ghi = [];
  for (const [ln, sl] of gop) {
    const d = D.done[norm(ln.Ma_Dong)] || {}, tong = so(ln.Tong_So_Luong);
    const sau = (d[nc(buoc)] || 0) + sl;
    ghi.push({ ln, buoc, sl });
    if (tong && sau > tong) vuot.push({ maDong: ln.Ma_Dong, nhan: ln.Nhan, tong, sau });
    // Mọi công đoạn trước phải có ít nhất "sau" chi tiết; thiếu bao nhiêu thì cần nhập bù bấy nhiêu
    for (let j = 0; j < k; j++) {
      const daCo = d[nc(D.steps[j])] || 0;
      if (daCo < sau) nhayCoc.push({ maDong: ln.Ma_Dong, nhan: ln.Nhan, buoc: D.steps[j], daCo, can: sau, thieu: sau - daCo, thuTu: j });
    }
  }
  nhayCoc.sort((a, b) => a.thuTu - b.thuTu || String(a.maDong).localeCompare(String(b.maDong)));
  return { buoc, ghi, nhayCoc, vuot };
}

export default handler(async (req) => {
  needMethod(req, 'POST');
  const u = await requireUser(req);
  const b = body(req);
  if (b.a !== 'kiemTra' && b.a !== 'ghi') throw new HttpError(400, 'Thao tác không hợp lệ');
  const D = await napPhieu(String(b.maPSX || '').trim());
  if (/HỦY|HUỶ|HOÀN THÀNH/.test(nc(D.p.Trang_Thai))) throw new HttpError(409, `Phiếu ${D.p.Ma_PSX} đang ở trạng thái "${D.p.Trang_Thai}" – không ghi sản lượng`);
  const A = phanTich(u, D, String(b.congDoan || ''), b.items);
  const out = (x) => ({ maDong: x.maDong, nhan: x.nhan, buoc: x.buoc, daCo: x.daCo, can: x.can, thieu: x.thieu });
  if (b.a === 'kiemTra') return { ok: true, buoc: A.buoc, nhayCoc: A.nhayCoc.map(out), vuot: A.vuot };

  if (A.nhayCoc.length && !b.xacNhanBu)
    throw new HttpError(409, 'Có công đoạn trước chưa nhập đủ – cần xác nhận nhập bù', { nhayCoc: A.nhayCoc.map(out), vuot: A.vuot });
  if (A.vuot.length && !b.xacNhanVuot)
    throw new HttpError(409, 'Số lượng vượt tổng của dòng – cần xác nhận', { nhayCoc: A.nhayCoc.map(out), vuot: A.vuot });

  const t = thoiGian(), ghiChu = String(b.ghiChu || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  const id = () => crypto.randomBytes(4).toString('hex');
  const rows = [];
  const dong = o => D.gHead.map(h => (h in o ? o[h] : ''));        // đặt giá trị đúng cột theo tiêu đề sheet
  // Bù trước (theo thứ tự công đoạn) rồi mới tới lượt ghi chính
  for (const x of A.nhayCoc)
    rows.push(dong({ ID: id(), Ma_Dong: x.maDong, Cong_Doan: x.buoc, Nguoi_Cap_Nhat: u.email, Thoi_Gian: t, So_Luong: x.thieu,
      Ghi_Chu: `[Nhập bù] khi ghi ${A.buoc}` + (ghiChu ? ' – ' + ghiChu : '') }));
  for (const g of A.ghi)
    rows.push(dong({ ID: id(), Ma_Dong: g.ln.Ma_Dong, Cong_Doan: g.buoc, Nguoi_Cap_Nhat: u.email, Thoi_Gian: t, So_Luong: g.sl,
      Ghi_Chu: (A.vuot.some(v => v.maDong === g.ln.Ma_Dong) ? '[Vượt tổng SL] ' : '') + ghiChu }));
  await append(S.gsl, rows);                                         // 1 lần ghi cho cả lượt chính và lượt bù
  const tongGhi = A.ghi.reduce((a, g) => a + g.sl, 0), tongBu = A.nhayCoc.reduce((a, x) => a + x.thieu, 0);
  await log(u, 'GHI_SAN_LUONG', D.p.Ma_PSX, { congDoan: A.buoc, dong: A.ghi.length, soLuong: tongGhi, nhapBu: tongBu, vuot: A.vuot.length });
  return { ok: true, buoc: A.buoc, soDong: A.ghi.length, soLuong: tongGhi, soBu: A.nhayCoc.length, tongBu };
});
