const DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];
const MONSHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

export function pad(n: number): string {
  return n < 10 ? '0' + n : String(n);
}

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayYmd(): string {
  return ymd(new Date());
}

export function parseYmd(s: string): Date {
  const p = (s || '').split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400000) + 1;
}

export function thaiDate(s: string): string {
  const p = (s || '').split('-');
  if (p.length !== 3) return '';
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (Number.isNaN(d.getTime())) return '';
  return `วัน${DAYS[d.getDay()]}ที่ ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear() + 543}`;
}

export function thaiDateParts(s: string): { dayName: string; dateNum: number; month: string; yearBe: number } | null {
  const p = (s || '').split('-');
  if (p.length !== 3) return null;
  const d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  if (Number.isNaN(d.getTime())) return null;
  return {
    dayName: DAYS[d.getDay()],
    dateNum: d.getDate(),
    month: MONTHS[d.getMonth()],
    yearBe: d.getFullYear() + 543,
  };
}

export function shortDate(s: string): string {
  const d = parseYmd(s);
  if (Number.isNaN(d.getTime())) return s;
  return `${d.getDate()} ${MONSHORT[d.getMonth()]} ${d.getFullYear() + 543}`;
}

export function fiscalYearOfDate(d: Date): number {
  return d.getMonth() + 1 >= 10 ? d.getFullYear() + 1 : d.getFullYear();
}

export function fiscalYearOfYmd(s: string): number {
  const p = (s || '').split('-');
  const y = Number(p[0]);
  const m = Number(p[1]);
  if (!y || !m) return fiscalYearOfDate(new Date());
  return m >= 10 ? y + 1 : y;
}

export function fiscalYearRange(fy: number): { start: string; end: string; beYear: number; label: string } {
  const start = `${fy - 1}-10-01`;
  const end = `${fy}-09-30`;
  const beYear = fy + 543;
  const label = `${shortDate(start)} – ${shortDate(end)}`;
  return { start, end, beYear, label };
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return 'r' + crypto.randomUUID().slice(0, 8);
  }
  return 'r' + Math.random().toString(36).slice(2, 10);
}

export function nameInitial(name: string): string {
  const clean = (name || '').replace(/^\s*(นางสาว|น\.ส\.|นาง|นาย|คุณ)\s*/, '');
  const m = clean.match(/[ก-ฮA-Za-z]/);
  return m ? m[0].toUpperCase() : '+';
}

export function cropPhotoToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.type && !/^image\//.test(file.type)) {
      reject(new Error('กรุณาเลือกไฟล์รูปภาพ (.jpg, .png หรือ .webp)'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('อ่านไฟล์รูปไม่ได้ กรุณาลองไฟล์อื่น'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('ไม่สามารถเปิดรูปภาพนี้ได้ กรุณาลองไฟล์อื่น'));
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลรูปภาพได้'));
          return;
        }
        const m = Math.min(img.width, img.height);
        const sx = (img.width - m) / 2;
        const sy = (img.height - m) * 0.3; // เน้นช่วงบนของภาพเพื่อให้ใบหน้าอยู่กลางกรอบ
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, size, size);
        ctx.drawImage(img, sx, sy, m, m, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function isValidHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidAppsScriptUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'script.google.com' || parsed.hostname === 'script.googleusercontent.com') &&
      parsed.pathname.includes('/exec')
    );
  } catch {
    return false;
  }
}
