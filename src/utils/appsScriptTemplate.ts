export const DEFAULT_SHEET_ID = '1bkYdqrhaXsuOm9C_IpMozJeHbJXZ9uZZFKu8Mgw5h2w';
export const DEFAULT_FOLDER_ID = '1AEEArJFiRVkhVHvP_npLF8eETE-Ab2NY';
export const DEFAULT_SHEET_NAME = 'daily-status-report';

function sanitizeId(value: string, fallback: string): string {
  const clean = value.trim().replace(/[^A-Za-z0-9_-]/g, '');
  return clean || fallback;
}

function sanitizeSheetName(value: string): string {
  const clean = value.trim().replace(/['"\\/\r\n]/g, '').slice(0, 80);
  return clean || DEFAULT_SHEET_NAME;
}

export function buildAppsScriptCode(sheetId: string, folderId: string, sheetName: string): string {
  const sId = sanitizeId(sheetId, DEFAULT_SHEET_ID);
  const fId = sanitizeId(folderId, DEFAULT_FOLDER_ID);
  const sName = sanitizeSheetName(sheetName);

  return `/**
 * รายงานสถานภาพประจำวัน + บันทึกการลา (Google Apps Script JSON API)
 * ใช้เชื่อมต่อระหว่างหน้าเว็บ (GitHub Pages / เว็บโฮสติ้ง) กับ Google Sheets และ Google Drive
 * ไฟล์: Code.gs
 */
const SHEET_ID = '${sId}';
const FOLDER_ID = '${fId}';
const SHEET_NAME = '${sName}';

// อายุ Session Token (วินาที) = 6 ชั่วโมง
const SESSION_TTL_SEC = 21600;
const MAX_LOGIN_FAILS = 5;
const LOCKOUT_SEC = 600; // ล็อกชั่วคราว 10 นาทีเมื่อกรอกรหัสผิดเกินกำหนด
const MAX_IMAGE_BASE64_LEN = 4 * 1024 * 1024; // จำกัดขนาดรูป ~3MB

// kind: meta | person | leave
const HEADER = ['kind', 'id', 'name', 'position', 'photoId', 'personId', 'type', 'from', 'to', 'note'];

/**
 * 1) รันฟังก์ชันนี้ 1 ครั้งใน Apps Script Editor (เลือก authorizeAll แล้วกด Run)
 *    เพื่อขอสิทธิ์ Sheets/Drive และตรวจสอบว่าเข้าถึงชีตกับโฟลเดอร์ได้จริง
 */
function authorizeAll() {
  const sh = getSheet_();
  const folder = DriveApp.getFolderById(FOLDER_ID);
  const f = folder.createFile(Utilities.newBlob('test', 'text/plain', 'test-delete-me.txt'));
  f.setTrashed(true);
  Logger.log('OK: ชีต "' + sh.getName() + '" และโฟลเดอร์ "' + folder.getName() + '" ใช้งานได้');
}

/**
 * 2) ตั้งรหัสผ่านสำหรับเข้าใช้งานเว็บ (รัน 1 ครั้ง หรือเมื่อต้องการรีเซ็ตรหัสผ่าน)
 *    วิธีทำ: ไปที่ Project Settings (ฟันเฟือง) > Script Properties
 *    เพิ่ม Property ชื่อ INITIAL_PASSWORD และใส่รหัสผ่านที่ต้องการ (อย่างน้อย 6 ตัวอักษร)
 *    จากนั้นกลับมาเลือกฟังก์ชัน setupPassword แล้วกด Run
 *    (ระบบจะเข้ารหัสแบบ SHA-256 + Salt แล้วลบ INITIAL_PASSWORD ออกให้อัตโนมัติ)
 */
function setupPassword() {
  const props = PropertiesService.getScriptProperties();
  const raw = String(props.getProperty('INITIAL_PASSWORD') || '').trim();
  if (raw.length < 6) {
    throw new Error('กรุณาตั้งค่า Script Property ชื่อ INITIAL_PASSWORD (อย่างน้อย 6 ตัวอักษร) ก่อนรันฟังก์ชันนี้');
  }
  savePasswordHash_(raw);
  props.deleteProperty('INITIAL_PASSWORD');
  Logger.log('OK: ตั้งรหัสผ่านเรียบร้อยแล้ว และลบค่าเริ่มต้นออกจาก Script Properties แล้ว');
}

/** API Status check (ไม่เปิดเผยข้อมูลใดๆ) */
function doGet() {
  return jsonOut_({
    ok: true,
    service: 'daily-status-report-api',
    configured: hasPassword_(),
  });
}

/** JSON API หลัก — เรียกจากหน้าเว็บผ่าน POST (Content-Type: text/plain) เพื่อเลี่ยง CORS preflight */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonOut_({ ok: false, error: 'ไม่มีข้อมูลคำขอ' });
    }
    let body;
    try {
      body = JSON.parse(e.postData.contents);
    } catch (err) {
      return jsonOut_({ ok: false, error: 'รูปแบบข้อมูล JSON ไม่ถูกต้อง' });
    }

    const action = String(body.action || '');

    if (action === 'ping') {
      return jsonOut_({ ok: true, configured: hasPassword_() });
    }

    if (action === 'login') {
      return handleLogin_(String(body.password || ''), Boolean(body.includeState));
    }

    if (action === 'logout') {
      const token = String(body.token || '');
      if (token) CacheService.getScriptCache().remove('sess_' + token);
      return jsonOut_({ ok: true });
    }

    // ทุกคำสั่งที่เหลือต้องผ่านการยืนยัน Session Token
    const authToken = requireAuth_(String(body.token || ''));
    if (!authToken) {
      return jsonOut_({ ok: false, unauthorized: true, error: 'เซสชันหมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่' });
    }

    if (action === 'getState') {
      const includePhotos = body.includePhotos !== false;
      return jsonOut_({ ok: true, data: getState_(includePhotos) });
    }

    if (action === 'getPhotos') {
      return jsonOut_({ ok: true, photos: getPhotos_(body.photoIds) });
    }

    if (action === 'saveState') {
      return jsonOut_(saveState_(body.payload || {}, body.baseRev));
    }

    if (action === 'uploadPhoto') {
      const up = uploadPhoto_(body.pid, body.dataUrl, body.oldId);
      return jsonOut_({ ok: true, fileId: up.fileId, rev: up.rev });
    }

    if (action === 'deletePhoto') {
      const pidToDel = String(body.photoId || '');
      trash_(pidToDel);
      if (pidToDel) CacheService.getScriptCache().remove('ph_' + pidToDel);
      return jsonOut_({ ok: true });
    }

    if (action === 'saveExport') {
      const res = saveExport_(body.dataUrl, body.filename);
      return jsonOut_({ ok: true, id: res.id, url: res.url });
    }

    if (action === 'changePassword') {
      return jsonOut_(handleChangePassword_(String(body.currentPassword || ''), String(body.newPassword || ''), authToken));
    }

    return jsonOut_({ ok: false, error: 'ไม่รู้จักคำสั่ง: ' + s_(action, 40) });
  } catch (err) {
    return jsonOut_({ ok: false, error: (err && err.message) ? String(err.message) : String(err) });
  }
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ---------- ระบบรหัสผ่านและ Session ---------- */

function hasPassword_() {
  const props = PropertiesService.getScriptProperties();
  return Boolean(props.getProperty('PASSWORD_HASH') && props.getProperty('PASSWORD_SALT'));
}

function sha256Hex_(input) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, input, Utilities.Charset.UTF_8);
  return digest.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function safeEqual_(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function savePasswordHash_(plain) {
  const salt = Utilities.getUuid() + '-' + Date.now();
  const hash = sha256Hex_(salt + ':' + plain);
  PropertiesService.getScriptProperties().setProperties({
    PASSWORD_SALT: salt,
    PASSWORD_HASH: hash,
  });
}

function verifyPassword_(plain) {
  const props = PropertiesService.getScriptProperties();
  const salt = props.getProperty('PASSWORD_SALT') || '';
  const stored = props.getProperty('PASSWORD_HASH') || '';
  if (!salt || !stored) return false;
  const candidate = sha256Hex_(salt + ':' + plain);
  return safeEqual_(candidate, stored);
}

function issueToken_() {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  CacheService.getScriptCache().put('sess_' + token, '1', SESSION_TTL_SEC);
  return token;
}

function requireAuth_(token) {
  if (!token || token.length < 32) return '';
  const cache = CacheService.getScriptCache();
  const key = 'sess_' + token;
  if (!cache.get(key)) return '';
  cache.put(key, '1', SESSION_TTL_SEC);
  return token;
}

function handleLogin_(password, includeState) {
  if (!hasPassword_()) {
    return jsonOut_({
      ok: false,
      needsSetup: true,
      error: 'ยังไม่ได้ตั้งรหัสผ่านใน Apps Script กรุณาเพิ่ม Script Property ชื่อ INITIAL_PASSWORD แล้วรัน setupPassword()',
    });
  }

  const cache = CacheService.getScriptCache();
  const failKey = 'login_fail_count';
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= MAX_LOGIN_FAILS) {
    return jsonOut_({
      ok: false,
      error: 'กรอกรหัสผ่านผิดเกินกำหนด ระบบล็อกชั่วคราว 10 นาที กรุณาลองใหม่ภายหลัง',
    });
  }

  if (!verifyPassword_(password)) {
    cache.put(failKey, String(fails + 1), LOCKOUT_SEC);
    const remain = Math.max(0, MAX_LOGIN_FAILS - (fails + 1));
    return jsonOut_({
      ok: false,
      error: remain > 0
        ? 'รหัสผ่านไม่ถูกต้อง (ลองได้อีก ' + remain + ' ครั้ง)'
        : 'รหัสผ่านไม่ถูกต้อง ระบบล็อกชั่วคราว 10 นาที',
    });
  }

  cache.remove(failKey);
  const token = issueToken_();
  const out = { ok: true, token: token, expiresIn: SESSION_TTL_SEC };
  // ส่งข้อมูลจากชีตกลับไปในรอบเดียวกัน (ไม่โหลดรูป Drive ในรอบนี้เพื่อให้เข้าสู่ระบบเร็วที่สุด)
  if (includeState) {
    out.data = getState_(false);
  }
  return jsonOut_(out);
}

function handleChangePassword_(currentPassword, newPassword, token) {
  if (!verifyPassword_(currentPassword)) {
    return { ok: false, error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' };
  }
  const clean = newPassword.trim();
  if (clean.length < 6) {
    return { ok: false, error: 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร' };
  }
  savePasswordHash_(clean);
  CacheService.getScriptCache().put('sess_' + token, '1', SESSION_TTL_SEC);
  return { ok: true };
}

/* ---------- Google Sheets & Google Drive ---------- */

function getSheet_() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, HEADER.length).setValues([HEADER]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readValues_(sh) {
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, HEADER.length).getDisplayValues();
}

function readRev_(values) {
  for (let i = 0; i < values.length; i++) {
    if (values[i][0] === 'meta' && values[i][1] === 'rev') return Number(values[i][2]) || 0;
  }
  return 0;
}

function inFolder_(file) {
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === FOLDER_ID) return true;
  }
  return false;
}

function s_(x, max) {
  return String(x == null ? '' : x).slice(0, max || 2000);
}

function readPhotoDataUrl_(photoId, cache, toCache) {
  const cleanId = s_(photoId, 100);
  if (!cleanId) return '';
  const f = DriveApp.getFileById(cleanId);
  if (!inFolder_(f)) return '';
  const b = f.getBlob();
  const ct = String(b.getContentType() || '');
  const mime = /^image\\/(jpeg|jpg|png|webp|gif)$/i.test(ct) ? ct : 'image/jpeg';
  const dataUrl = 'data:' + mime + ';base64,' + Utilities.base64Encode(b.getBytes());
  if (cache && dataUrl.length < 95000) {
    if (toCache) {
      toCache['ph_' + cleanId] = dataUrl;
    } else {
      try { cache.put('ph_' + cleanId, dataUrl, SESSION_TTL_SEC); } catch (e) {}
    }
  }
  return dataUrl;
}

function getPhotos_(rawIds) {
  const ids = Array.isArray(rawIds)
    ? rawIds.map(function (x) { return s_(x, 100).trim(); }).filter(Boolean).slice(0, 100)
    : [];
  const uniqueIds = [];
  const seen = {};
  ids.forEach(function (id) {
    if (!seen[id]) {
      seen[id] = true;
      uniqueIds.push(id);
    }
  });
  if (uniqueIds.length === 0) return {};

  const cache = CacheService.getScriptCache();
  const keys = uniqueIds.map(function (id) { return 'ph_' + id; });
  const cached = cache.getAll(keys) || {};
  const result = {};
  const toCache = {};

  uniqueIds.forEach(function (id) {
    const hit = cached['ph_' + id];
    if (hit) {
      result[id] = hit;
      return;
    }
    try {
      const dataUrl = readPhotoDataUrl_(id, cache, toCache);
      if (dataUrl) result[id] = dataUrl;
    } catch (e) {}
  });

  if (Object.keys(toCache).length > 0) {
    try { cache.putAll(toCache, SESSION_TTL_SEC); } catch (e) {}
  }
  return result;
}

function getState_(includePhotos) {
  const values = readValues_(getSheet_());
  const st = { title: '', rev: readRev_(values), rows: [], leaves: [], empty: true };
  const photoIds = [];

  values.forEach(function (v) {
    if (v[0] === 'meta' && v[1] === 'title') {
      st.title = v[2];
    } else if (v[0] === 'person') {
      const p = { id: v[1], name: v[2], pos: v[3], photoId: v[4] };
      if (includePhotos && p.photoId) photoIds.push(p.photoId);
      st.rows.push(p);
    } else if (v[0] === 'leave') {
      st.leaves.push({
        id: v[1],
        pid: v[5],
        type: v[6],
        from: v[7],
        to: v[8],
        note: v[9],
        pname: v[2],
        ppos: v[3],
      });
    }
  });

  if (includePhotos && photoIds.length > 0) {
    const photoMap = getPhotos_(photoIds);
    st.rows.forEach(function (p) {
      if (p.photoId && photoMap[p.photoId]) {
        p.photo = photoMap[p.photoId];
      }
    });
  }

  st.empty = st.rows.length === 0 && st.leaves.length === 0;
  return st;
}

function saveState_(payload, baseRev) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = getSheet_();
    const cur = readRev_(readValues_(sh));
    if (Number(baseRev) !== cur) return { ok: false, conflict: true };

    const rev = cur + 1;
    const out = [];
    const blank = function (a) {
      while (a.length < HEADER.length) a.push('');
      return a;
    };
    out.push(blank(['meta', 'title', s_(payload.title, 300)]));
    out.push(blank(['meta', 'rev', String(rev)]));
    (payload.rows || []).forEach(function (r) {
      out.push(blank(['person', s_(r.id, 40), s_(r.name, 300), s_(r.pos, 300), s_(r.photoId, 100)]));
    });
    (payload.leaves || []).forEach(function (l) {
      out.push([
        'leave',
        s_(l.id, 40),
        s_(l.pname, 300),
        s_(l.ppos, 300),
        '',
        s_(l.pid, 40),
        s_(l.type, 20),
        s_(l.from, 10),
        s_(l.to, 10),
        s_(l.note, 2000),
      ]);
    });

    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HEADER.length).clearContent();
    const rg = sh.getRange(2, 1, out.length, HEADER.length);
    rg.setNumberFormat('@');
    rg.setValues(out);
    return { ok: true, rev: rev };
  } finally {
    lock.releaseLock();
  }
}

function uploadPhoto_(pid, dataUrl, oldId) {
  const m = /^data:image\\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('รูปแบบรูปภาพไม่ถูกต้อง');
  if (m[2].length > MAX_IMAGE_BASE64_LEN) throw new Error('ไฟล์รูปมีขนาดใหญ่เกินกำหนด');
  const mime = m[1] === 'png' ? 'image/png' : 'image/jpeg';
  const ext = m[1] === 'png' ? 'png' : 'jpg';
  const cleanPid = s_(pid, 40);
  const blob = Utilities.newBlob(
    Utilities.base64Decode(m[2]),
    mime,
    'photo-' + cleanPid.replace(/[^\\w-]/g, '') + '-' + Date.now() + '.' + ext
  );
  let folder;
  try {
    folder = DriveApp.getFolderById(FOLDER_ID);
  } catch (e) {
    throw new Error('เปิดโฟลเดอร์ไม่ได้ (' + e.message + ')');
  }
  const file = folder.createFile(blob);
  const newId = file.getId();
  const cache = CacheService.getScriptCache();
  if (String(dataUrl || '').length < 95000) {
    try { cache.put('ph_' + newId, String(dataUrl), SESSION_TTL_SEC); } catch (e) {}
  }
  if (oldId) {
    trash_(oldId);
    cache.remove('ph_' + String(oldId));
  }

  // อัปเดต photoId ลง Google Sheet ทันที ป้องกันรูปหายหากผู้ใช้ล็อกออกหรือรีเฟรชก่อน saveState
  let nextRev = undefined;
  const lock = LockService.getScriptLock();
  if (lock.tryLock(10000)) {
    try {
      const sh = getSheet_();
      const values = readValues_(sh);
      let updated = false;
      for (let i = 0; i < values.length; i++) {
        if (values[i][0] === 'person' && values[i][1] === cleanPid) {
          const cell = sh.getRange(i + 2, 5);
          cell.setNumberFormat('@');
          cell.setValue(newId);
          updated = true;
          break;
        }
      }
      if (updated) {
        const cur = readRev_(values);
        nextRev = cur + 1;
        for (let j = 0; j < values.length; j++) {
          if (values[j][0] === 'meta' && values[j][1] === 'rev') {
            const revCell = sh.getRange(j + 2, 3);
            revCell.setNumberFormat('@');
            revCell.setValue(String(nextRev));
            break;
          }
        }
      }
    } finally {
      lock.releaseLock();
    }
  }

  return { fileId: newId, rev: nextRev };
}

function trash_(id) {
  if (!id) return;
  try {
    const f = DriveApp.getFileById(String(id));
    if (inFolder_(f)) f.setTrashed(true);
  } catch (e) {}
}

function saveExport_(dataUrl, filename) {
  const m = /^data:image\\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('รูปแบบรูปภาพไม่ถูกต้อง');
  if (m[1].length > MAX_IMAGE_BASE64_LEN) throw new Error('ไฟล์ภาพมีขนาดใหญ่เกินกำหนด');
  const name = s_(filename, 100).replace(/[^\\w.-]/g, '_') || ('report-' + Date.now() + '.jpg');
  const file = DriveApp.getFolderById(FOLDER_ID)
    .createFile(Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', name));
  return { id: file.getId(), url: file.getUrl() };
}
`;
}
