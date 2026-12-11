/* Ứng dụng điện thoại Trí Cao (PWA) */
'use strict';
const { api, esc, num, norm, fSL, fM3, pad, keyNgay, hienNgay, thuCua, gioGhi, badge, bar, can, badgeYC } = TC;
const $ = id => document.getElementById(id);
let U = null, M = null, F = null, YC = [], dataAt = 0;
const st = { q: '', loc: 'chay', ycLoc: 'cho', slNgay: '', sx: 'moi', lsxTab: 'ct', ctLoc: 'chua', ctCD: '', pLoc: '', pSx: '' };
let installEvt = null;

/* ---------- Khung ---------- */
function toast(m, ms) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 3200); }
function loading(on) { $('loading').style.display = on ? 'block' : 'none'; }
function loi(e) { if (e && e.status === 401) return hienDangNhap(false); toast('Lỗi: ' + (e && e.message || e), 6000); }
const jsq = s => esc(String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
const tenNg = e => (M && M.tenNguoi[norm(e)]) || e || '';

/** Bảng trượt (bottom sheet). buttons: [{t, cls, fn(el) → Promise; false = giữ mở}] */
function sheet(o) {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = '<div class="sheet"><div class="sh"><h2>' + o.title + '</h2><button data-x>✕</button></div><div class="sb">' + o.body + '<div class="err"></div></div><div class="sf"></div></div>';
  const close = () => bg.remove();
  bg.addEventListener('click', e => { if (e.target === bg) close(); });
  bg.querySelector('[data-x]').onclick = close;
  const sf = bg.querySelector('.sf'), err = bg.querySelector('.err');
  (o.buttons || []).forEach(b => {
    const btn = document.createElement('button'); btn.textContent = b.t; if (b.cls) btn.className = b.cls;
    btn.onclick = async () => {
      err.textContent = ''; sf.querySelectorAll('button').forEach(x => { x.disabled = true; });
      try { const r = await b.fn(bg.querySelector('.sheet')); if (r !== false) close(); }
      catch (e) { if (e.status === 401) { close(); hienDangNhap(false); } else { err.textContent = e.message; err.scrollIntoView({ block: 'nearest' }); } }
      finally { sf.querySelectorAll('button').forEach(x => { x.disabled = false; }); }
    };
    sf.appendChild(btn);
  });
  if (!o.buttons || !o.buttons.length) sf.remove();
  document.body.appendChild(bg);
  if (o.onOpen) o.onOpen(bg.querySelector('.sheet'));
  return bg;
}

/* ---------- Đăng nhập ---------- */
function hienDangNhap(needSetup, msg) {
  U = null;
  $('authBox').innerHTML = needSetup
    ? '<h2>Chưa khởi tạo</h2><p class="t2">Hệ thống chưa có quản trị viên. Hãy khởi tạo trên máy tính trước.</p>'
    : '<h2>Trí Cao</h2><p class="t2">Đăng nhập ứng dụng điện thoại</p><form onsubmit="event.preventDefault();dangNhap(this)">' +
      '<label class="fld"><span>Email</span><input name="email" type="email" required autocomplete="username" autocapitalize="none"></label>' +
      '<label class="fld"><span>Mật khẩu</span><input name="password" type="password" required autocomplete="current-password"></label>' +
      '<button class="pri block">Đăng nhập</button><div class="err">' + esc(msg || '') + '</div></form>';
  $('auth').style.display = 'flex';
}
async function dangNhap(f) {
  const err = f.querySelector('.err'), b = f.querySelector('button'); err.textContent = ''; b.disabled = true;
  try { const r = await api('/api/auth?a=login', { body: Object.fromEntries(new FormData(f)) }); U = r.user; vaoApp(); }
  catch (e) { err.textContent = e.message; } finally { b.disabled = false; }
}
async function dangXuat() { try { await api('/api/auth?a=logout', { body: {} }); } catch (e) { /* bỏ qua */ } location.hash = ''; hienDangNhap(false); }
async function khoiDong() {
  try { const r = await api('/api/auth?a=me', { allowFail: true }); if (r.ok) { U = r.user; vaoApp(); } else hienDangNhap(r.needSetup); }
  catch (e) { hienDangNhap(false, e.message); }
}
function vaoApp() { $('auth').style.display = 'none'; taiDuLieu(false); taiYC(); }

/* ---------- Dữ liệu ---------- */
async function taiDuLieu(fresh) {
  loading(true);
  try {
    const r = await api('/api/data' + (fresh ? '?fresh=1' : ''));
    U = r.user; F = r.fields; M = TC.buildModel(r.data); dataAt = r.at;
    demYC(); render();
  } catch (e) { loi(e); } finally { loading(false); }
}
async function taiYC() { try { YC = (await api('/api/requests')).list; demYC(); if (route()[0] === 'yc') render(); } catch (e) { loi(e); } }
function demYC() {
  const n = YC.filter(r => r.trangThai === 'CHO_DUYET' && r.nguoiDeXuat !== (U && U.email)).length;
  const el = $('cntYC'); el.hidden = !(n && can(U, 'duyet')); el.textContent = n;
}
// Tự làm mới khi mở lại ứng dụng sau hơn 1 phút
document.addEventListener('visibilitychange', () => { if (!document.hidden && U && Date.now() - dataAt > 60_000) { taiDuLieu(false); taiYC(); } });

/* ---------- Điều hướng theo hash: #lsx, #lsx/<so>, #psx/<ma>, #quet, #nhap/<ma phiếu>, #sl, #yc, #yc/<id>, #toi ---------- */
const route = () => (location.hash.slice(1) || 'lsx').split('/').map(decodeURIComponent);
function diTab(v) { location.hash = v; }
window.addEventListener('hashchange', render);
function render() {
  if (!U) return;
  const [v, id] = route();
  if (v !== 'quet') tatQuet();                       // rời màn hình quét → tắt camera
  const tab = v === 'psx' ? 'lsx' : v === 'nhap' ? 'quet' : v;
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === tab));
  $('back').hidden = !id;
  const view = $('view');
  if (!M) { view.innerHTML = '<div class="empty">Đang tải…</div>'; return; }
  const fn = { lsx: id ? vLSX : vDanhSach, psx: vPhieu, quet: vQuet, nhap: vNhap, sl: vSanLuong, yc: id ? vYC : vDsYC, toi: vToi }[v] || vDanhSach;
  fn(view, id);
  if (!id) window.scrollTo(0, 0);
}
function setTitle(t) { $('title').textContent = t; }

/* ---------- Danh sách lệnh ---------- */
function vDanhSach(view) {
  setTitle('Lệnh sản xuất');
  const q = norm(st.q);
  const ds = M.lsx.filter(l => (!q || l.searchText.includes(q)) &&
    (st.loc === 'all' || (st.loc === 'xong' ? l.pct >= 1 || /HOÀN THÀNH/.test(norm(l.Trang_Thai)) : st.loc === 'tre' ? l.tre : l.pct < 1 && !/HỦY|HUỶ|HOÀN THÀNH/.test(norm(l.Trang_Thai))))).slice().reverse();
  const tg = s => { const d = TC.parseNgay(s); return d ? d.getTime() : Infinity; };
  const SX = { moi: null, cu: (a, b) => M.lsx.indexOf(a) - M.lsx.indexOf(b), han: (a, b) => tg(a.Ngay_Hoan_Thanh) - tg(b.Ngay_Hoan_Thanh),
    tien: (a, b) => a.pct - b.pct, tienGiam: (a, b) => b.pct - a.pct, so: (a, b) => String(a.So_LSX).localeCompare(String(b.So_LSX), 'vi', { numeric: true }) };
  if (SX[st.sx]) ds.sort(SX[st.sx]);
  const allP = ds.flatMap(l => l.psx);
  view.innerHTML =
    '<input id="q" type="search" placeholder="Tìm lệnh, sản phẩm, phiếu, vật liệu, nhãn…" value="' + esc(st.q) + '">' +
    '<div class="chips">' + [['chay', 'Đang thực hiện'], ['tre', 'Trễ hạn'], ['xong', 'Hoàn thành'], ['all', 'Tất cả']].map(c =>
      '<button class="' + (st.loc === c[0] ? 'on' : '') + '" onclick="st.loc=\'' + c[0] + '\';render()">' + c[1] + '</button>').join('') + '</div>' +
    '<div class="row" style="margin-bottom:10px"><span class="t2">Sắp xếp</span><select class="sel" onchange="st.sx=this.value;render()">' +
    [['moi', 'Mới nhất trước'], ['cu', 'Cũ nhất trước'], ['han', 'Hạn hoàn thành gần nhất'], ['tien', 'Tiến độ thấp nhất'], ['tienGiam', 'Tiến độ cao nhất'], ['so', 'Theo số lệnh']]
      .map(o => '<option value="' + o[0] + '"' + (st.sx === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>' +
    '<div class="kpis"><div class="kpi"><div class="l">Lệnh</div><div class="v">' + ds.length + '</div></div>' +
    '<div class="kpi"><div class="l">Phiếu hoàn thành</div><div class="v">' + allP.filter(p => p.pct >= 1).length + '/' + allP.length + '</div></div></div>' +
    (ds.length ? ds.map(l => '<div class="card tap" onclick="location.hash=\'lsx/' + encodeURIComponent(l.So_LSX) + '\'">' +
      '<div class="row"><div class="grow"><div class="t1">' + esc(l.So_LSX) + '</div><div class="t2 ell">' + esc(l.Ten_LSX) + '</div></div><div>' + badge(l.Trang_Thai) + '</div></div>' +
      '<div class="t2" style="margin-top:4px">Hạn ' + esc(l.Ngay_Hoan_Thanh || '—') + ' · ' + l.psx.length + ' phiếu · ' + l.soCT + ' chi tiết' +
      (l.tre ? ' <span class="badge b-late">Trễ hạn</span>' : '') + '</div>' + bar(l.pct) + '</div>').join('')
      : '<div class="empty">Không có lệnh phù hợp.</div>');
  const inp = $('q');
  inp.addEventListener('input', () => { st.q = inp.value; clearTimeout(inp._t); inp._t = setTimeout(() => { render(); const n = $('q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 350); });
}

/* ---------- Chi tiết lệnh ---------- */
function stepChips(p) {
  return '<div class="steps">' + p.steps.map((s, i) => '<span class="step ' + ((s.tong > 0 && s.xong >= s.tong) ? 'done' : (i === p.curIdx ? 'cur' : '')) + '">' + esc(s.ten) + '</span>').join('') + '</div>';
}
function vLSX(view, so) {
  const l = M.lsx.find(x => x.So_LSX === so);
  if (!l) { view.innerHTML = '<div class="empty">Không tìm thấy lệnh ' + esc(so) + ' (có thể đã bị xoá).</div>'; return; }
  setTitle(l.So_LSX);
  const cho = YC.filter(r => r.trangThai === 'CHO_DUYET' && norm(r.soLSX) === norm(so));
  view.innerHTML = '<div class="card"><div class="t1">' + esc(l.Ten_LSX) + '</div>' +
    '<div class="meta"><div><b>Trạng thái</b>' + badge(l.Trang_Thai) + (l.tre ? ' <span class="badge b-late">Trễ</span>' : '') + '</div><div><b>Hạn hoàn thành</b>' + esc(l.Ngay_Hoan_Thanh || '—') + '</div>' +
    '<div><b>Ngày cấp</b>' + esc(l.Ngay_Cap_Lenh) + '</div><div><b>Người cấp</b>' + esc(l.nguoi) + '</div></div>' + bar(l.pct) + '</div>' +
    (cho.length ? '<div class="infobox">Có ' + cho.length + ' yêu cầu đang chờ duyệt cho lệnh này. <a href="#yc">Xem</a></div>' : '') +
    (can(U, 'de_xuat') ? '<div class="acts"><button onclick="suaLSX(\'' + jsq(so) + '\')">✎ Đề xuất sửa</button><button onclick="xoa(\'LSX\',\'' + jsq(so) + '\')">🗑 Đề xuất xoá</button></div>' : '') +
    '<div class="seg">' + [['ct', 'Chi tiết (' + l.soCT + ')'], ['phieu', 'Phiếu (' + l.psx.length + ')']].map(c =>
      '<button class="' + (st.lsxTab === c[0] ? 'on' : '') + '" onclick="st.lsxTab=\'' + c[0] + '\';render()">' + c[1] + '</button>').join('') + '</div>' +
    (st.lsxTab === 'phieu' ? dsPhieuLenh(l) : dsChiTietLenh(l));
}
/** Tab "Phiếu" của lệnh: lọc theo tiến độ, sắp xếp */
function dsPhieuLenh(l) {
  if (!l.psx.length) return '<div class="empty">Chưa có phiếu.</div>';
  let ps = l.psx.filter(p => !st.pLoc || (st.pLoc === 'xong' ? p.pct >= 1 : p.pct < 1));
  if (st.pSx === 'tien') ps = ps.slice().sort((a, b) => a.pct - b.pct);
  if (st.pSx === 'cd') ps = ps.slice().sort((a, b) => (a.curIdx < 0 ? 99 : a.curIdx) - (b.curIdx < 0 ? 99 : b.curIdx));
  return '<div class="chips">' + [['', 'Tất cả'], ['chua', 'Chưa xong'], ['xong', 'Đã xong']].map(c =>
      '<button class="' + (st.pLoc === c[0] ? 'on' : '') + '" onclick="st.pLoc=\'' + c[0] + '\';render()">' + c[1] + '</button>').join('') +
    '<select class="sel" onchange="st.pSx=this.value;render()">' + [['', 'Thứ tự phiếu'], ['tien', 'Tiến độ thấp trước'], ['cd', 'Công đoạn chậm trước']]
      .map(o => '<option value="' + o[0] + '"' + (st.pSx === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></div>' +
    (ps.length ? ps.map(p => '<div class="card tap" onclick="location.hash=\'psx/' + encodeURIComponent(p.Ma_PSX) + '\'">' +
      '<div class="row"><div class="grow"><div class="t1">' + esc(p.Ma_PSX) + '</div><div class="t2 ell">' + esc(p.Vat_Lieu) + ' · ' + p.lines.length + ' chi tiết</div></div>' + badge(p.Trang_Thai) + '</div>' +
      stepChips(p) + bar(p.pct) + '</div>').join('') : '<div class="empty">Không có phiếu phù hợp.</div>');
}
/** Tab "Chi tiết" của lệnh: từng chi tiết đang ở công đoạn nào, xong chưa – để chủ động đôn đốc (dí hàng).
    Chi tiết chậm nhất (ít công đoạn xong nhất) đứng đầu mỗi sản phẩm. */
function dsChiTietLenh(l) {
  const all = l.sanPham.flatMap(s => s.dong.map(d => ({ s, d, td: TC.tienDoDong(M, d.p, d.ln) })));
  if (!all.length) return '<div class="empty">Lệnh chưa có chi tiết.</div>';
  const nXong = all.filter(x => x.td.xong).length;
  const theoCD = {}; all.filter(x => x.td.buoc).forEach(x => { theoCD[x.td.buoc.ten] = (theoCD[x.td.buoc.ten] || 0) + 1; });
  const cds = TC.sapCD(M, Object.keys(theoCD));
  if (st.ctCD && !theoCD[st.ctCD]) st.ctCD = '';
  const ds = all.filter(x => (st.ctLoc === 'all' || (st.ctLoc === 'xong' ? x.td.xong : !x.td.xong)) && (!st.ctCD || (x.td.buoc && x.td.buoc.ten === st.ctCD)));
  let h = '<div class="kpis"><div class="kpi"><div class="l">Chi tiết xong</div><div class="v">' + nXong + '<small style="font-size:14px;color:var(--muted)">/' + all.length + '</small></div></div>' +
    '<div class="kpi"><div class="l">Bộ đồng bộ</div><div class="v">' + fSL(l.boDongBo) + '<small style="font-size:14px;color:var(--muted)">/' + fSL(l.boTong) + '</small></div></div></div>' +
    (cds.length ? '<h3>Chi tiết chưa xong đang ở công đoạn</h3><div class="chips wrap">' + cds.map(c =>
      '<button class="' + (st.ctCD === c ? 'on' : '') + '" onclick="st.ctCD=st.ctCD===\'' + jsq(c) + '\'?\'\':\'' + jsq(c) + '\';st.ctLoc=\'chua\';render()">' + esc(c) + ' <b>' + theoCD[c] + '</b></button>').join('') + '</div>' : '') +
    '<div class="chips">' + [['chua', 'Chưa xong (' + (all.length - nXong) + ')'], ['xong', 'Đã xong (' + nXong + ')'], ['all', 'Tất cả']].map(c =>
      '<button class="' + (st.ctLoc === c[0] ? 'on' : '') + '" onclick="st.ctLoc=\'' + c[0] + '\';' + (c[0] === 'xong' ? 'st.ctCD=\'\';' : '') + 'render()">' + c[1] + '</button>').join('') + '</div>';
  if (!ds.length) return h + '<div class="empty">' + (st.ctLoc === 'chua' && !st.ctCD ? '🎉 Mọi chi tiết đã xong.' : 'Không có chi tiết phù hợp.') + '</div>';
  l.sanPham.forEach(s => {
    const cua = ds.filter(x => x.s === s).sort((a, b) => a.td.soXong / (a.td.steps.length || 1) - b.td.soXong / (b.td.steps.length || 1) || (a.td.buoc ? a.td.buoc.x / (a.td.tong || 1) : 1) - (b.td.buoc ? b.td.buoc.x / (b.td.tong || 1) : 1));
    if (!cua.length) return;
    h += '<h3>' + esc(s.maSP) + (s.tenSP ? ' · ' + esc(s.tenSP) : '') + ' <span style="text-transform:none">– ' + fSL(s.dongBo) + '/' + fSL(s.sl) + ' bộ</span></h3><div class="card lines">' +
      cua.map(({ d, td }) => '<div class="ln tap" onclick="location.hash=\'psx/' + encodeURIComponent(d.p.Ma_PSX) + '\'"><div class="row"><div class="grow"><b>' + esc(d.ten) + '</b>' +
        '<div class="t2">' + esc(d.p.Ma_PSX.replace(l.So_LSX + '-', '')) + ' · ' + esc(d.ln.Dai) + '×' + esc(d.ln.Rong) + ' · SL ' + fSL(td.tong) + ' · ' + esc(d.p.Vat_Lieu) + '</div></div>' +
        (td.xong ? '<span class="badge b-done">✔ Xong</span>' : td.buoc ? '<div style="text-align:right"><span class="badge b-run">' + esc(td.buoc.ten) + '</span><div class="t2">' + fSL(td.buoc.x) + '/' + fSL(td.tong) +
          (td.truoc ? ' · có sẵn ' + fSL(td.truoc.x - td.buoc.x) : '') + '</div></div>' : '<span class="badge">Chưa có CĐ</span>') + '</div>' +
        '<div class="steps mini">' + td.steps.map((x, i) => '<span class="step ' + (x.t > 0 && x.x >= x.t ? 'done' : i === td.cur ? 'cur' : '') + '">' + esc(x.ten) +
          (x.t > 0 && x.x < x.t && x.x > 0 ? ' ' + fSL(x.x) + '/' + fSL(x.t) : '') + '</span>').join('') + '</div></div>').join('') + '</div>';
  });
  return h;
}

/* ---------- Chi tiết phiếu ---------- */
function vPhieu(view, ma) {
  const p = M.psxTheoMa[norm(ma)];
  if (!p) { view.innerHTML = '<div class="empty">Không tìm thấy phiếu ' + esc(ma) + '.</div>'; return; }
  setTitle(p.Ma_PSX);
  view.innerHTML = '<div class="card"><div class="row"><div class="grow t1">' + esc(p.Vat_Lieu) + '</div>' + badge(p.Trang_Thai) + '</div>' +
    '<div class="meta"><div><b>Lệnh</b><a href="#lsx/' + encodeURIComponent(p.Lenh_SX) + '">' + esc(p.Lenh_SX) + '</a></div><div><b>Người thực hiện</b>' + esc(p.nguoi) + '</div>' +
    '<div><b>Ngày nhận</b>' + esc(p.Ngay_Nhan_Phieu) + '</div><div><b>Lượt ghi SL</b>' + p.soSL + '</div></div>' + stepChips(p) + bar(p.pct) + '</div>' +
    (p.steps.some(x => duocNhap(x.ten)) ? '<button class="pri block" style="margin-bottom:10px" onclick="location.hash=\'nhap/' + encodeURIComponent(p.Ma_PSX) + '\'">✍ Nhập sản lượng</button>' : '') +
    (can(U, 'de_xuat') ? '<div class="acts"><button onclick="suaLSX(\'' + jsq(p.Lenh_SX) + '\',\'' + jsq(p.Ma_PSX) + '\')">✎ Đề xuất sửa</button><button onclick="xoa(\'PSX\',\'' + jsq(p.Ma_PSX) + '\')">🗑 Đề xuất xoá</button></div>' : '') +
    '<h3>Chi tiết (' + p.lines.length + ') – đã làm / tổng</h3><div class="card lines">' +
    (p.lines.length ? p.lines.map(l => {
      const d = M.done[norm(l.Ma_Dong)] || {}, t = num(l.Tong_So_Luong);
      return '<div class="ln"><div class="row"><div class="grow"><b>' + esc(l.Nhan) + '</b><div class="t2">' + esc(l.Ma_Dong) + ' · ' + esc(l.Dai) + '×' + esc(l.Rong) + ' · SL ' + esc(l.Tong_So_Luong) + '</div></div></div>' +
        '<div class="grid2">' + p.steps.map(s => { const x = d[s.ten] || 0; return '<div>' + esc(s.ten) + ': <span class="' + (x >= t && t > 0 ? 'cell-ok' : x > 0 ? 'cell-part' : 'cell-zero') + '">' + x + '/' + t + '</span></div>'; }).join('') + '</div></div>';
    }).join('') : '<div class="empty">Không có chi tiết.</div>') + '</div>';
}

/* ---------- Đề xuất sửa ---------- */
function oNhap(s, k, f, v) {
  const [type, label] = F[s].fields[f];
  const list = f === 'Trang_Thai' ? ' list="dlTT"' : /^CD\d+$/.test(f) ? ' list="dlCD"' : '';
  const im = type === 'num' ? ' inputmode="decimal"' : type === 'date' ? ' inputmode="numeric" placeholder="dd/mm/yyyy"' : '';
  return '<label class="fld"><span>' + esc(label) + '</span><input data-s="' + s + '" data-k="' + esc(k) + '" data-f="' + f + '" data-o="' + esc(v) + '" value="' + esc(v) + '"' + list + im +
    ' oninput="this.classList.toggle(\'chg\',this.value.trim()!==this.dataset.o.trim())"></label>';
}
function formPhieu(p) {
  return Object.keys(F.PSX.fields).map(f => oNhap('PSX', p.Ma_PSX, f, p[f])).join('') +
    '<h3>Chi tiết</h3>' + p.lines.map(l => '<details class="pf"><summary>' + esc(l.Ma_Dong) + ' · ' + esc(l.Nhan) + '</summary><div class="in">' +
      Object.keys(F.CT.fields).map(f => oNhap('CT', l.Ma_Dong, f, l[f])).join('') + '</div></details>').join('');
}
function suaLSX(so, maPsx) {
  const l = M.lsx.find(x => x.So_LSX === so); if (!l) return;
  const p = maPsx ? M.psxTheoMa[norm(maPsx)] : null;
  const body = '<datalist id="dlTT">' + M.tatCaTT.map(t => '<option value="' + esc(t) + '">').join('') + '</datalist>' +
    '<datalist id="dlCD">' + M.tatCaCD.map(t => '<option value="' + esc(t) + '">').join('') + '</datalist>' +
    '<div class="infobox">Chỉ ô đổi màu vàng được gửi. Cần một tài khoản duyệt khác xác nhận.</div>' +
    (p ? formPhieu(p) : Object.keys(F.LSX.fields).map(f => oNhap('LSX', l.So_LSX, f, l[f])).join('')) +
    '<label class="fld"><span>Lý do sửa</span><textarea id="lyDo" rows="2"></textarea></label>';
  sheet({
    title: 'Sửa ' + esc(p ? p.Ma_PSX : l.So_LSX), body,
    buttons: [{ t: 'Gửi đề xuất', cls: 'pri', fn: async s => {
      const changes = [...s.querySelectorAll('input[data-f]')].filter(i => i.value.trim() !== i.dataset.o.trim()).map(i => ({ s: i.dataset.s, k: i.dataset.k, f: i.dataset.f, n: i.value.trim() }));
      if (!changes.length) throw new Error('Bạn chưa thay đổi ô nào');
      const r = await api('/api/requests', { body: { a: 'create', loai: 'SUA', so_lsx: l.So_LSX, changes, ly_do: s.querySelector('#lyDo').value } });
      toast(r.applied ? 'Đã áp dụng' : 'Đã gửi yêu cầu – chờ duyệt'); taiYC(); taiDuLieu(true);
    } }]
  });
}

/* ---------- Đề xuất xoá ---------- */
function xoa(kind, key) {
  const ps = kind === 'LSX' ? M.lsx.find(x => x.So_LSX === key).psx : [M.psxTheoMa[norm(key)]];
  const soCT = ps.reduce((a, p) => a + p.lines.length, 0), soSL = ps.reduce((a, p) => a + p.soSL, 0);
  sheet({
    title: 'Xoá ' + (kind === 'LSX' ? 'lệnh ' : 'phiếu ') + esc(key),
    body: '<div class="warnbox">Sẽ xoá ' + (kind === 'LSX' ? '1 lệnh, ' : '') + ps.length + ' phiếu, ' + soCT + ' dòng chi tiết' + (soSL ? '. Đã có <b>' + soSL + '</b> lượt ghi sản lượng.' : '.') + '</div>' +
      (soSL ? '<label class="fld" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="xoaSL" style="width:auto"> Xoá cả ' + soSL + ' lượt ghi sản lượng</label>' +
        '<div class="infobox">Lệnh đã sản xuất nên đổi trạng thái thành "Huỷ" thay vì xoá.</div>' : '') +
      '<label class="fld"><span>Lý do xoá (bắt buộc)</span><textarea id="lyDo" rows="3"></textarea></label>' +
      '<p class="t2">Bước 1/2. Người duyệt khác phải gõ lại mã để xác nhận. Dữ liệu được sao lưu, có thể khôi phục.</p>',
    buttons: [{ t: 'Gửi đề xuất xoá', cls: 'danger', fn: async s => {
      const x = s.querySelector('#xoaSL');
      await api('/api/requests', { body: { a: 'create', loai: kind === 'LSX' ? 'XOA_LSX' : 'XOA_PSX', key, xoa_san_luong: !!(x && x.checked), ly_do: s.querySelector('#lyDo').value } });
      toast('Đã gửi yêu cầu xoá – chờ duyệt'); taiYC(); taiDuLieu(true);
    } }]
  });
}

/* ---------- Sản lượng ---------- */
function vSanLuong(view) {
  setTitle('Sản lượng');
  const homNay = new Date(), kHom = keyNgay(homNay.getFullYear(), homNay.getMonth() + 1, homNay.getDate());
  const ngay = st.slNgay || kHom;
  const ds = M.sl.filter(r => r.ngay === ngay);
  const theoCD = {}; ds.forEach(r => { const o = theoCD[r.cd] = theoCD[r.cd] || { q: 0, m3: 0, n: 0 }; o.q += r.q; o.m3 += r.m3; o.n++; });
  const q = ds.reduce((a, r) => a + r.q, 0), m3 = ds.reduce((a, r) => a + r.m3, 0);
  view.innerHTML = '<input type="date" id="slNgay" value="' + ngay + '" max="' + kHom + '">' +
    '<p class="t2" style="margin:6px 2px">' + thuCua(ngay) + ', ' + hienNgay(ngay) + '</p>' +
    '<div class="kpis"><div class="kpi"><div class="l">Chi tiết</div><div class="v">' + fSL(q) + '</div></div><div class="kpi"><div class="l">Khối lượng</div><div class="v">' + fM3(m3) + '<small style="font-size:13px"> m³</small></div></div></div>' +
    (ds.length ? '<h3>Theo công đoạn</h3>' + TC.sapCD(M, Object.keys(theoCD)).map(c => '<div class="card row"><div class="grow t1">' + esc(c) + '</div><div style="text-align:right"><b>' + fSL(theoCD[c].q) + '</b><div class="t2">' + fM3(theoCD[c].m3) + ' m³ · ' + theoCD[c].n + ' lượt</div></div></div>').join('') +
      '<h3>Lượt ghi (' + ds.length + ')</h3><div class="card lines">' + ds.slice().sort((a, b) => gioGhi(b.g.Thoi_Gian).localeCompare(gioGhi(a.g.Thoi_Gian))).map(r =>
        '<div class="ln row"><div class="grow"><b>' + esc(r.cdGoc) + '</b> · ' + esc(r.dong ? r.dong.Nhan : r.g.Ma_Dong) + '<div class="t2">' + gioGhi(r.g.Thoi_Gian) + ' · ' + esc(r.lsx) + ' · ' + esc(tenNg(r.g.Nguoi_Cap_Nhat)) + '</div></div><b>' + fSL(r.q) + '</b></div>').join('') + '</div>'
      : '<div class="empty">Không có sản lượng trong ngày này.</div>');
  $('slNgay').onchange = e => { st.slNgay = e.target.value; render(); };
}

/* ---------- Yêu cầu / duyệt ---------- */
function vDsYC(view) {
  setTitle('Yêu cầu sửa / xoá');
  const ds = YC.filter(r => st.ycLoc === 'all' || (st.ycLoc === 'cho' ? r.trangThai === 'CHO_DUYET' : r.nguoiDeXuat === U.email));
  view.innerHTML = '<div class="chips">' + [['cho', 'Chờ duyệt'], ['toi', 'Của tôi'], ['all', 'Tất cả']].map(c =>
    '<button class="' + (st.ycLoc === c[0] ? 'on' : '') + '" onclick="st.ycLoc=\'' + c[0] + '\';render()">' + c[1] + '</button>').join('') +
    '<button onclick="taiYC()">⟳</button></div>' +
    (ds.length ? ds.map(r => '<div class="card tap" onclick="location.hash=\'yc/' + encodeURIComponent(r.id) + '\'"><div class="row"><div class="grow"><div class="t1">' + esc(r.loaiTen) + ' ' + esc(r.doiTuong) + '</div>' +
      '<div class="t2">' + esc(tenNg(r.nguoiDeXuat)) + ' · ' + esc(r.tgDeXuat) + '</div></div>' + badgeYC(r.trangThai) + '</div><div class="t2" style="margin-top:6px">' + esc(r.tomTat) + '</div></div>').join('')
      : '<div class="empty">Không có yêu cầu.</div>');
}
function bangThayDoi(r) {
  if (r.loai !== 'SUA') {
    const c = r.noiDung.count || {};
    return '<div class="warnbox">' + esc(r.tomTat) + (r.noiDung.xoaSanLuong ? '<br><b>Xoá cả ' + (c.gsl || 0) + ' lượt ghi sản lượng</b>' : '') + '</div>';
  }
  return '<div class="card diff">' + (r.noiDung.changes || []).map(c => '<div class="ln" style="padding:6px 0;border-bottom:1px solid var(--line)"><div class="t2">' + esc(F[c.s].ten) + ' ' + esc(c.k) + ' · ' + esc(F[c.s].fields[c.f][1]) + '</div>' +
    '<del>' + esc(c.o || '(trống)') + '</del> → <ins>' + esc(c.n || '(trống)') + '</ins></div>').join('') + '</div>';
}
function vYC(view, id) {
  const r = YC.find(x => x.id === id);
  if (!r) { view.innerHTML = '<div class="empty">Không tìm thấy yêu cầu.</div>'; return; }
  setTitle(r.loaiTen + ' ' + r.doiTuong);
  const cho = r.trangThai === 'CHO_DUYET';
  const duyet = cho && can(U, 'duyet') && r.nguoiDeXuat !== U.email;
  const huy = cho && (r.nguoiDeXuat === U.email || U.role === 'admin');
  view.innerHTML = '<div class="card"><div class="row"><div class="grow t1">' + esc(r.id) + '</div>' + badgeYC(r.trangThai) + '</div>' +
    '<div class="meta"><div><b>Người đề xuất</b>' + esc(tenNg(r.nguoiDeXuat)) + '</div><div><b>Thời gian</b>' + esc(r.tgDeXuat) + '</div>' +
    '<div><b>Người duyệt</b>' + esc(tenNg(r.nguoiDuyet) || '—') + '</div><div><b>Duyệt lúc</b>' + esc(r.tgDuyet || '—') + '</div></div>' +
    '<div><b class="t2">LÝ DO</b><div>' + esc(r.lyDo || '—') + '</div></div>' + (r.ghiChuDuyet ? '<div style="margin-top:6px"><b class="t2">GHI CHÚ DUYỆT</b><div>' + esc(r.ghiChuDuyet) + '</div></div>' : '') + '</div>' +
    bangThayDoi(r) +
    (cho && r.nguoiDeXuat === U.email && can(U, 'duyet') ? '<div class="infobox">Đây là yêu cầu của bạn – cần một tài khoản duyệt khác xác nhận.</div>' : '') +
    (duyet ? '<div class="acts"><button class="ok" onclick="duyet(\'' + jsq(id) + '\')">✔ Duyệt</button><button onclick="tuChoi(\'' + jsq(id) + '\')">✖ Từ chối</button></div>' : '') +
    (huy ? '<button class="block" onclick="huyYC(\'' + jsq(id) + '\')">Huỷ yêu cầu</button>' : '');
}
function duyet(id) {
  const r = YC.find(x => x.id === id), xoaYC = r.loai !== 'SUA';
  sheet({
    title: 'Bước 2/2 – Xác nhận',
    body: bangThayDoi(r) + (xoaYC ? '<label class="fld"><span>Gõ lại mã <b style="color:var(--red)">' + esc(r.doiTuong) + '</b> để xác nhận xoá</span><input id="xn" autocomplete="off" autocapitalize="characters"></label>' : '') +
      '<label class="fld"><span>Ghi chú (không bắt buộc)</span><input id="gc"></label>',
    buttons: [{ t: xoaYC ? 'Xác nhận XOÁ' : 'Xác nhận áp dụng', cls: xoaYC ? 'danger' : 'ok', fn: async s => {
      const x = s.querySelector('#xn');
      await api('/api/requests', { body: { a: 'approve', id, confirm: x ? x.value : '', note: s.querySelector('#gc').value } });
      toast('Đã duyệt ' + r.doiTuong); await taiYC(); taiDuLieu(true);
    } }]
  });
}
function tuChoi(id) {
  sheet({
    title: 'Từ chối yêu cầu', body: '<label class="fld"><span>Lý do từ chối (bắt buộc)</span><textarea id="gc" rows="3"></textarea></label>',
    buttons: [{ t: 'Từ chối', cls: 'danger', fn: async s => { await api('/api/requests', { body: { a: 'reject', id, note: s.querySelector('#gc').value } }); toast('Đã từ chối'); await taiYC(); taiDuLieu(true); } }]
  });
}
function huyYC(id) {
  sheet({
    title: 'Huỷ yêu cầu?', body: '<p>Không có thay đổi nào được ghi vào sheet.</p>',
    buttons: [{ t: 'Huỷ yêu cầu', cls: 'danger', fn: async () => { await api('/api/requests', { body: { a: 'cancel', id } }); toast('Đã huỷ'); await taiYC(); taiDuLieu(true); } }]
  });
}

/* ======================= QUÉT MÃ & NHẬP SẢN LƯỢNG ======================= */
/** Quyền nhập theo công đoạn (máy chủ kiểm tra lại): tên gốc, "CẮT VÁN" cho phép cả "CẮT VÁN 2". */
const goc = s => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'D').toUpperCase().replace(/[^A-Z0-9*]+/g, ' ').trim().replace(/\s+\d+$/, '');
const duocNhap = buoc => !!U && (U.role === 'admin' || (U.congDoan || []).includes('*') || (U.congDoan || []).some(c => goc(c) === goc(buoc)));
const phieuDong = p => /HỦY|HUỶ|HOÀN THÀNH/.test(norm(p.Trang_Thai));

/** Chuỗi quét được → mã phiếu. Nhận: mã phiếu, mã dòng (…-P01-03), hoặc đường dẫn có #psx/… / #nhap/… */
function maTuQR(t) {
  t = String(t || '').trim();
  const m = t.match(/#(?:psx|nhap)\/([^/?#\s]+)/i); if (m) t = decodeURIComponent(m[1]);
  t = t.toUpperCase();
  if (M.psxTheoMa[norm(t)]) return M.psxTheoMa[norm(t)].Ma_PSX;
  const d = t.replace(/-\d+$/, '');                     // mã dòng → mã phiếu
  return M.psxTheoMa[norm(d)] ? M.psxTheoMa[norm(d)].Ma_PSX : null;
}

let quet = null;   // { stream, timer, det, last, lastAt }
function tatQuet() {
  if (!quet) return;
  clearTimeout(quet.timer); quet.dung = true;
  if (quet.stream) quet.stream.getTracks().forEach(t => t.stop());
  quet = null;
}
let jsQRLib = null;
function napJsQR() {     // dự phòng cho iPhone (Safari chưa có BarcodeDetector) – jsQR 1.4.0, khoá phiên bản + kiểm tra toàn vẹn
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (jsQRLib) return jsQRLib;
  jsQRLib = new Promise(ok => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
    s.integrity = 'sha384-b5Ya4Bq3qCyz39m2ISh+4DxjAIljdeFwK/BsXLuj9gugaNwAcj/ia15fxNZL9Nlx';
    s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.jsQR || null);
    s.onerror = () => { jsQRLib = null; ok(null); };
    document.head.appendChild(s);
  });
  return jsQRLib;
}
function moPhieuQuet(text) {
  const ma = maTuQR(text);
  if (!ma) { toast('Không tìm thấy phiếu "' + String(text).slice(0, 40) + '"'); return false; }
  if (navigator.vibrate) navigator.vibrate(80);
  tatQuet();
  location.hash = 'nhap/' + encodeURIComponent(ma);
  return true;
}
function vQuet(view) {
  setTitle('Quét mã phiếu');
  view.innerHTML = '<div class="scan"><video id="scVideo" playsinline muted></video><div class="khung"></div><div id="scMsg" class="scmsg">Đang mở camera…</div></div>' +
    '<p class="t2" style="text-align:center;margin:8px 0 2px">Đưa mã QR trên phiếu sản xuất vào giữa khung</p>' +
    '<h3>Hoặc nhập mã phiếu</h3><form class="row" onsubmit="event.preventDefault();moPhieuQuet(this.ma.value)">' +
    '<input name="ma" id="scMa" placeholder="vd. MO261003-HT-P19" autocapitalize="characters" autocomplete="off" style="flex:1"><button class="pri">Mở</button></form>' +
    '<div id="scGoiY"></div>';
  const inp = $('scMa');
  inp.addEventListener('input', () => {
    const q = norm(inp.value);
    $('scGoiY').innerHTML = q.length < 3 ? '' : M.psx.filter(p => norm(p.Ma_PSX).includes(q) && !phieuDong(p)).slice(0, 8).map(p =>
      '<div class="card tap" onclick="moPhieuQuet(\'' + jsq(p.Ma_PSX) + '\')"><b>' + esc(p.Ma_PSX) + '</b><div class="t2">' + esc(p.Vat_Lieu) + ' · ' + p.lines.length + ' chi tiết</div></div>').join('');
  });
  batCamera();
}
async function batCamera() {
  tatQuet();
  const q = quet = { dung: false };
  const msg = t => { const el = $('scMsg'); if (el) { el.textContent = t; el.hidden = !t; } };
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg('Thiết bị không hỗ trợ camera – hãy nhập mã phiếu bên dưới'); return; }
  try {
    q.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  } catch (e) {
    msg(e && e.name === 'NotAllowedError' ? 'Chưa cho phép dùng camera. Vào cài đặt trình duyệt → cho phép Camera, hoặc nhập mã bên dưới.' : 'Không mở được camera – hãy nhập mã phiếu bên dưới');
    return;
  }
  if (q.dung || quet !== q) { q.stream.getTracks().forEach(t => t.stop()); return; }
  const v = $('scVideo'); if (!v) { tatQuet(); return; }
  v.srcObject = q.stream; await v.play().catch(() => {});
  // Ưu tiên bộ đọc có sẵn (Android Chrome); không có thì dùng jsQR
  if ('BarcodeDetector' in window) {
    try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) q.det = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { /* dùng jsQR */ }
  }
  const lib = q.det ? null : await napJsQR();
  if (!q.det && !lib) { msg('Không tải được bộ đọc mã – hãy nhập mã phiếu bên dưới'); return; }
  msg('');
  const cv = document.createElement('canvas'), ctx = cv.getContext('2d', { willReadFrequently: true });
  const vong = async () => {
    if (q.dung || quet !== q) return;
    let text = null;
    try {
      if (v.readyState >= 2 && v.videoWidth) {
        if (q.det) { const r = await q.det.detect(v); if (r.length) text = r[0].rawValue; }
        else {
          const sc = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
          cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
          ctx.drawImage(v, 0, 0, cv.width, cv.height);
          const r = lib(ctx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
          if (r) text = r.data;
        }
      }
    } catch (e) { /* khung hình lỗi – bỏ qua */ }
    if (text && !(text === q.last && Date.now() - q.lastAt < 3000)) {
      q.last = text; q.lastAt = Date.now();
      if (moPhieuQuet(text)) return;
    }
    q.timer = setTimeout(vong, 180);
  };
  vong();
}

/* ---------- Nhập sản lượng 1 phiếu ---------- */
const nhapCD = {};        // mã phiếu → công đoạn đang chọn
function vNhap(view, ma) {
  const p = M.psxTheoMa[norm(ma)];
  if (!p) { view.innerHTML = '<div class="empty">Không tìm thấy phiếu ' + esc(ma) + '.</div><button class="block" onclick="diTab(\'quet\')">📷 Quét lại</button>'; return; }
  setTitle('Nhập ' + p.Ma_PSX);
  const duoc = p.steps.filter(s => duocNhap(s.ten));
  let cd = nhapCD[p.Ma_PSX];
  if (!cd || !duoc.some(s => s.ten === cd)) { const c = duoc.find(s => s.tong === 0 || s.xong < s.tong) || duoc[0]; cd = c ? c.ten : null; }
  nhapCD[p.Ma_PSX] = cd;
  const k = p.steps.findIndex(s => s.ten === cd);
  const head = '<div class="card"><div class="row"><div class="grow"><div class="t1">' + esc(p.Ma_PSX) + '</div><div class="t2">' + esc(p.Vat_Lieu) + ' · lệnh ' + esc(p.Lenh_SX) + '</div></div>' + badge(p.Trang_Thai) + '</div>' +
    '<div class="t2" style="margin-top:4px">' + esc([...new Set(p.lines.map(l => { const i = String(l.Nhan).indexOf(' - '); return i > 0 ? l.Nhan.slice(i + 3) : l.Nhan; }))].join(' / ')) + '</div></div>';
  if (phieuDong(p)) { view.innerHTML = head + '<div class="warnbox">Phiếu đang ở trạng thái "' + esc(p.Trang_Thai) + '" – không ghi sản lượng.</div>'; return; }
  if (!duoc.length) {
    view.innerHTML = head + '<div class="warnbox">Bạn chưa được phân quyền nhập công đoạn nào của phiếu này (' + esc(p.steps.map(s => s.ten).join(', ')) + '). Liên hệ quản trị để được cấp quyền.</div>' +
      '<button class="block" onclick="location.hash=\'psx/' + encodeURIComponent(p.Ma_PSX) + '\'">Xem chi tiết phiếu</button>';
    return;
  }
  const chip = (s, i) => {
    const ok = duocNhap(s.ten), xong = s.tong > 0 && s.xong >= s.tong;
    return '<button class="cdb' + (s.ten === cd ? ' on' : '') + (xong ? ' xong' : '') + '"' + (ok ? ' onclick="nhapCD[\'' + jsq(p.Ma_PSX) + '\']=\'' + jsq(s.ten) + '\';render()"' : ' disabled') + '>' +
      '<span class="n">' + (i + 1) + '</span>' + (ok ? '' : '🔒 ') + esc(s.ten) + '<small>' + fSL(s.xong) + '/' + fSL(s.tong) + '</small></button>';
  };
  const truoc = k > 0 ? p.steps[k - 1].ten : null;
  view.innerHTML = head +
    '<h3>Công đoạn</h3><div class="cds">' + p.steps.map(chip).join('') + '</div>' +
    '<div class="row" style="margin:12px 2px 6px"><h3 style="margin:0;flex:1">Nhập ' + esc(cd) + '</h3>' +
    '<button style="padding:6px 10px;font-size:13px" onclick="dienDu(true)">Điền đủ</button><button style="padding:6px 10px;font-size:13px" onclick="dienDu(false)">Xoá</button></div>' +
    '<div class="card lines">' + p.lines.map(l => {
      const d = M.done[norm(l.Ma_Dong)] || {}, t = num(l.Tong_So_Luong), x = d[cd] || 0, con = Math.max(0, t - x);
      const xt = truoc ? (d[truoc] || 0) : null;
      return '<div class="ln"><div class="row"><div class="grow"><b>' + esc(l.Nhan) + '</b><div class="t2">' + esc(l.Dai) + '×' + esc(l.Rong) + ' · đã ' +
        '<span class="' + (x >= t && t > 0 ? 'cell-ok' : x > 0 ? 'cell-part' : 'cell-zero') + '">' + fSL(x) + '/' + fSL(t) + '</span>' +
        (truoc ? ' · ' + esc(truoc) + ': <span class="' + (xt < t ? 'cell-part' : 'cell-ok') + '">' + fSL(xt) + '</span>' : '') + '</div></div>' +
        '<input class="qty" type="number" inputmode="numeric" min="0" step="1" data-ma="' + esc(l.Ma_Dong) + '" data-con="' + con + '" placeholder="' + (con ? 'còn ' + fSL(con) : 'đủ') + '"></div></div>';
    }).join('') + '</div>' +
    '<label class="fld"><span>Ghi chú (không bắt buộc)</span><input id="nhGC" placeholder="vd. ca 2, máy số 3…"></label>' +
    '<button class="pri block big" id="nhLuu" onclick="luuSanLuong(\'' + jsq(p.Ma_PSX) + '\')">💾 Lưu sản lượng ' + esc(cd) + '</button>' +
    '<button class="block" onclick="diTab(\'quet\')">📷 Quét phiếu khác</button>';
}
function dienDu(du) { document.querySelectorAll('input.qty').forEach(i => { i.value = du && +i.dataset.con ? i.dataset.con : ''; }); }
async function luuSanLuong(ma) {
  const cd = nhapCD[ma];
  const items = [...document.querySelectorAll('input.qty')].map(i => ({ maDong: i.dataset.ma, sl: i.value.trim() })).filter(x => x.sl !== '' && +x.sl !== 0);
  if (!items.length) { toast('Chưa nhập số lượng nào'); return; }
  if (items.some(x => !/^\d+$/.test(x.sl))) { toast('Số lượng phải là số nguyên dương'); return; }
  const ghiChu = ($('nhGC') || {}).value || '';
  const btn = $('nhLuu'); btn.disabled = true; loading(true);
  let kt;
  try { kt = await api('/api/sanluong', { body: { a: 'kiemTra', maPSX: ma, congDoan: cd, items } }); }
  catch (e) { loi(e); btn.disabled = false; loading(false); return; }
  loading(false); btn.disabled = false;
  const ghi = async (bu, vuot) => {
    const r = await api('/api/sanluong', { body: { a: 'ghi', maPSX: ma, congDoan: cd, items, ghiChu, xacNhanBu: bu, xacNhanVuot: vuot } });
    toast('Đã ghi ' + fSL(r.soLuong) + ' chi tiết · ' + r.buoc + (r.tongBu ? '\nKèm nhập bù ' + fSL(r.tongBu) + ' ở công đoạn trước' : ''));
    await taiDuLieu(true);
  };
  if (!kt.nhayCoc.length && !kt.vuot.length) {
    btn.disabled = true;
    try { await ghi(false, false); } catch (e) { loi(e); } finally { const b = $('nhLuu'); if (b) b.disabled = false; }
    return;
  }
  // Cảnh báo nhảy cóc / vượt tổng → bắt buộc xác nhận
  const theoBuoc = {}; kt.nhayCoc.forEach(x => { (theoBuoc[x.buoc] = theoBuoc[x.buoc] || []).push(x); });
  const tongBu = kt.nhayCoc.reduce((a, x) => a + x.thieu, 0);
  sheet({
    title: kt.nhayCoc.length ? '⚠ Công đoạn bị nhảy cóc' : '⚠ Vượt tổng số lượng',
    body: (kt.nhayCoc.length ? '<div class="warnbox">Ghi <b>' + esc(cd) + '</b> nhưng công đoạn trước <b>chưa nhập đủ</b>. Nếu xác nhận, hệ thống sẽ <b>nhập bù ' + fSL(tongBu) +
      '</b> chi tiết vào các công đoạn trước (ghi chú "[Nhập bù]", tên bạn là người cập nhật).</div>' +
      Object.keys(theoBuoc).map(b => '<h3>' + esc(b) + ' – nhập bù</h3><div class="card lines">' + theoBuoc[b].map(x =>
        '<div class="ln row"><div class="grow">' + esc(x.nhan) + '<div class="t2">đã có ' + fSL(x.daCo) + ', cần ' + fSL(x.can) + '</div></div><b class="cell-part">+' + fSL(x.thieu) + '</b></div>').join('') + '</div>').join('') +
      '<label class="fld chk"><input type="checkbox" id="xnBu"> Tôi xác nhận các công đoạn trên đã làm thực tế và đồng ý nhập bù</label>' : '') +
      (kt.vuot.length ? '<h3>Vượt tổng số lượng của dòng</h3><div class="card lines">' + kt.vuot.map(x =>
        '<div class="ln row"><div class="grow">' + esc(x.nhan) + '</div><b style="color:var(--red)">' + fSL(x.sau) + ' / ' + fSL(x.tong) + '</b></div>').join('') + '</div>' +
        '<label class="fld chk"><input type="checkbox" id="xnVuot"> Tôi xác nhận số lượng vượt (làm thêm / bù hỏng)</label>' : ''),
    buttons: [{ t: 'Huỷ', fn: () => true }, { t: kt.nhayCoc.length ? 'Nhập bù & lưu' : 'Xác nhận & lưu', cls: 'pri', fn: async s => {
      const bu = s.querySelector('#xnBu'), vu = s.querySelector('#xnVuot');
      if (bu && !bu.checked) throw new Error('Hãy đánh dấu xác nhận nhập bù');
      if (vu && !vu.checked) throw new Error('Hãy đánh dấu xác nhận vượt số lượng');
      await ghi(!!bu, !!vu);
    } }]
  });
}

/* ---------- Tôi ---------- */
const laIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const daCai = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;
function vToi(view) {
  setTitle('Tài khoản');
  view.innerHTML = '<div class="card"><div class="t1">' + esc(U.name) + '</div><div class="t2">' + esc(U.email) + '</div><div style="margin-top:6px"><span class="badge b-run">' + esc(U.roleName) + '</span></div>' +
    '<div class="t2" style="margin-top:8px">Công đoạn được nhập sản lượng: <b>' + esc(U.role === 'admin' || (U.congDoan || []).includes('*') ? 'Tất cả' : (U.congDoan || []).join(', ') || 'Chưa được phân quyền') + '</b></div></div>' +
    (daCai() ? '' : '<div class="card"><div class="t1">Cài ứng dụng lên màn hình chính</div>' +
      (installEvt ? '<button class="pri block" onclick="caiDat()">📲 Cài ứng dụng</button>'
        : '<div class="t2" style="margin-top:6px">' + (laIOS ? 'Trên iPhone: mở bằng <b>Safari</b> → bấm nút <b>Chia sẻ</b> (⬆️) → <b>Thêm vào MH chính</b>.'
          : 'Trên Android: mở bằng <b>Chrome</b> → menu ⋮ → <b>Cài đặt ứng dụng</b> / <b>Thêm vào màn hình chính</b>.') + '</div>') + '</div>') +
    '<button class="block" onclick="doiMK()">Đổi mật khẩu</button><button class="block" onclick="dangXuat()">Đăng xuất</button>' +
    '<p class="t2" style="text-align:center;margin-top:20px">Trí Cao · ứng dụng điện thoại<br>Dữ liệu lúc ' + (dataAt ? new Date(dataAt).toLocaleString('vi-VN') : '—') + '</p>';
}
async function caiDat() { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; render(); }
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (route()[0] === 'toi') render(); });
function doiMK() {
  sheet({
    title: 'Đổi mật khẩu',
    body: '<label class="fld"><span>Mật khẩu hiện tại</span><input type="password" id="o" autocomplete="current-password"></label>' +
      '<label class="fld"><span>Mật khẩu mới (≥ 6 ký tự)</span><input type="password" id="n" autocomplete="new-password"></label>' +
      '<label class="fld"><span>Nhập lại</span><input type="password" id="n2" autocomplete="new-password"></label>',
    buttons: [{ t: 'Lưu', cls: 'pri', fn: async s => {
      const g = x => s.querySelector(x).value;
      if (g('#n') !== g('#n2')) throw new Error('Hai lần nhập không khớp');
      await api('/api/auth?a=password', { body: { old: g('#o'), password: g('#n') } }); toast('Đã đổi mật khẩu');
    } }]
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/m/sw.js', { scope: '/m/' }).catch(() => {});
khoiDong();
