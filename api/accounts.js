// /api/accounts – quản lý tài khoản & xem nhật ký (chỉ quản trị, chỉ trên máy tính).
//   GET                    danh sách tài khoản + danh sách Nguoi_Dung (gợi ý)
//   GET ?a=log             200 dòng nhật ký gần nhất
//   POST {a:'save', email, name, role, platform, active, password?, perms?:['bom_up',...], congDoan?:['CẮT VÁN',...|'*']}
// congDoan: công đoạn tài khoản được nhập sản lượng (theo tên gốc; "*" = tất cả).
import { handler, body, needMethod, HttpError, nowVN } from './_lib/http.js';
import { batchGet, q } from './_lib/google.js';
import {
  S, requireUser, readAccounts, saveAccount, hashPw, validPw, publicUser, toObjects, log, ROLES, PLATFORMS, PERMS, cleanCongDoan
} from './_lib/store.js';

export default handler(async (req) => {
  const u = await requireUser(req, 'admin');
  if (u.app !== 'pc') throw new HttpError(403, 'Quản lý tài khoản chỉ thực hiện trên máy tính');

  if (req.method === 'GET') {
    if (req.query.a === 'log') {
      const [v] = await batchGet([q(S.nk)]);
      return { ok: true, list: toObjects(v).reverse().slice(0, 300).map(({ _r, ...x }) => x) };
    }
    const [nd, cd] = await batchGet([q(S.nd), q(S.cd)]);
    // Danh mục công đoạn (tên gốc, bỏ số lặp) + gợi ý người phụ trách theo sheet Cong_Doan
    const BUOC = ['BỊ LIỆU', 'CẮT VÁN', 'CNC', 'DÁN BIÊN', 'ĐỊNH HÌNH', 'KHOAN THỦ CÔNG', '6 MẶT', 'KHOAN NGANG', 'MANG CÁ', 'ÉP VÁN', 'UV', 'KHO THÀNH PHẨM'];
    const cdRows = toObjects(cd);
    const congDoan = cleanCongDoan(BUOC.concat(cdRows.map(c => c.Ten_Cong_Doan)));
    const goiY = {};
    cdRows.forEach(c => String(c.Nguoi_Phu_Trach || '').split(/[,;s]+/).map(e => e.trim().toLowerCase()).filter(Boolean)
      .forEach(e => { const g = cleanCongDoan([c.Ten_Cong_Doan])[0]; if (g) (goiY[e] = goiY[e] || []).includes(g) || goiY[e].push(g); }));
    return {
      ok: true, roles: ROLES, platforms: PLATFORMS, perms: PERMS, congDoan, goiYCongDoan: goiY,
      list: (await readAccounts(true)).map(publicUser),
      nguoiDung: toObjects(nd).map(o => ({ email: String(o.Ma_NV || '').trim(), name: o.Ho_Ten }))
    };
  }

  needMethod(req, 'POST');
  const b = body(req);
  if (b.a !== 'save') throw new HttpError(400, 'Thao tác không hợp lệ');

  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Email không hợp lệ');
  if (!ROLES[b.role]) throw new HttpError(400, 'Vai trò không hợp lệ');
  if (!PLATFORMS[b.platform]) throw new HttpError(400, 'Nền tảng không hợp lệ');

  const list = await readAccounts(true);
  const old = list.find(a => a.email === email);
  const active = b.active !== false;
  if (!old) validPw(b.password);
  else if (b.password) validPw(b.password);

  // Không cho phép làm mất quản trị viên cuối cùng
  const adminsAfter = list.filter(a => a.role === 'admin' && a.active && a.email !== email).length + (b.role === 'admin' && active ? 1 : 0);
  if (!adminsAfter) throw new HttpError(400, 'Phải còn ít nhất 1 quản trị viên đang hoạt động');
  if (email === u.email && (!active || b.role !== 'admin' || b.platform === 'mobile'))
    throw new HttpError(400, 'Không thể tự khoá, tự hạ quyền hoặc tự chặn truy cập máy tính của chính mình');

  const perms = Array.isArray(b.perms) ? [...new Set(b.perms.filter(p => PERMS[p]))] : (old?.perms || []);
  const congDoan = Array.isArray(b.congDoan) ? cleanCongDoan(b.congDoan) : (old?.congDoan || []);
  const acc = {
    ...(old || {}), email, name: String(b.name || '').trim() || email, role: b.role, platform: b.platform, active, perms, congDoan,
    hash: b.password ? hashPw(b.password) : old.hash, created: old?.created || nowVN(), note: String(b.note || old?.note || '').slice(0, 200)
  };
  await saveAccount(acc);
  await log(u, old ? 'SUA_TAI_KHOAN' : 'TAO_TAI_KHOAN', email,
    { role: acc.role, platform: acc.platform, active, perms: perms.join(','), congDoan: congDoan.join(', '), doiMatKhau: !!b.password });
  return { ok: true, user: publicUser(acc) };
});
