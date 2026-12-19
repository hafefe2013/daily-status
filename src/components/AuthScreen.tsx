import { useState, type FormEvent } from 'react';
import { BookOpen, Eye, EyeOff, KeyRound, Link2, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { gasLogin, hashLocalPassword, verifyLocalPassword } from '../utils/api';
import { isValidAppsScriptUrl } from '../utils/dateUtils';

interface AuthScreenProps {
  initialApiUrl: string;
  hasLocalPassword: boolean;
  localSalt: string;
  localHash: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onLiveLoginSuccess: (apiUrl: string, token: string) => void;
  onDemoLoginSuccess: (newCreds?: { salt: string; hash: string }, openGuide?: boolean) => void;
}

export function AuthScreen({
  initialApiUrl,
  hasLocalPassword,
  localSalt,
  localHash,
  isDark,
  onToggleTheme,
  onLiveLoginSuccess,
  onDemoLoginSuccess,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'live' | 'demo'>(initialApiUrl ? 'live' : 'demo');
  const [apiUrl, setApiUrl] = useState(initialApiUrl);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleLiveSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    const trimmedUrl = apiUrl.trim();
    if (!isValidAppsScriptUrl(trimmedUrl)) {
      setError('กรุณาใส่ URL ของ Google Apps Script ที่ลงท้ายด้วย /exec');
      return;
    }
    if (!password) {
      setError('กรุณากรอกรหัสผ่าน');
      return;
    }
    setLoading(true);
    try {
      const res = await gasLogin(trimmedUrl, password);
      if (!res.ok || !res.token) {
        setError(res.error || 'เข้าสู่ระบบไม่สำเร็จ');
        return;
      }
      onLiveLoginSuccess(trimmedUrl, res.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (!hasLocalPassword) {
      const clean = password.trim();
      if (clean.length < 4) {
        setError('กรุณาตั้งรหัสผ่านอย่างน้อย 4 ตัวอักษร');
        return;
      }
      if (clean !== confirmPassword.trim()) {
        setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน');
        return;
      }
      setLoading(true);
      try {
        const creds = await hashLocalPassword(clean);
        onDemoLoginSuccess(creds, false);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('กรุณากรอกรหัสผ่านเพื่อเข้าใช้งาน');
      return;
    }
    setLoading(true);
    try {
      const ok = await verifyLocalPassword(password, localSalt, localHash);
      if (!ok) {
        setError('รหัสผ่านไม่ถูกต้อง กรุณาลองใหม่');
        return;
      }
      onDemoLoginSuccess(undefined, false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
        <span className="font-display font-bold text-lg tracking-tight whitespace-nowrap shrink-0">
          รายงานสถานภาพประจำวัน
        </span>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
          aria-label="สลับโหมดสี"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{isDark ? 'โหมดสว่าง' : 'โหมดมืด'}</span>
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-4xl grid md:grid-cols-5 gap-6 items-stretch">
          <section className="md:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="w-11 h-11 rounded-xl bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-blue-400 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h1 className="font-display font-bold text-2xl leading-snug text-balance">
                ระบบรายงานสถานภาพและบันทึกการลาของหน่วย
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                โฮสต์หน้าเว็บไว้บน GitHub Pages แล้วเชื่อมต่อข้อมูลและรูปภาพตรงเข้า Google Sheets และ Google Drive ผ่าน Google Apps Script โดยไม่ต้องใช้ฐานข้อมูล SQL
              </p>
            </div>

            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-400">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 mt-0.5 text-slate-500 shrink-0" />
                <span>ตรวจสอบรหัสผ่านแบบเข้ารหัส SHA-256 + Salt ก่อนเข้าดูหรือแก้ไขข้อมูล</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Link2 className="w-4 h-4 mt-0.5 text-slate-500 shrink-0" />
                <span>ส่งออกภาพอินโฟกราฟิก JPG และสถิติการลา Excel (.xlsx) ได้ในคลิกเดียว</span>
              </div>
              <button
                type="button"
                onClick={() => onDemoLoginSuccess(undefined, true)}
                className="mt-2 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer min-h-[42px]"
              >
                <BookOpen className="w-4 h-4" />
                <span>ดูวิธีเชื่อมต่อทีละขั้นตอน &amp; คัดลอก Code.gs</span>
              </button>
            </div>
          </section>

          <section className="md:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-center">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg mb-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'live'}
                onClick={() => {
                  setMode('live');
                  setError('');
                  setPassword('');
                }}
                className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                  mode === 'live'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                เชื่อม Google Sheet
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'demo'}
                onClick={() => {
                  setMode('demo');
                  setError('');
                  setPassword('');
                  setConfirmPassword('');
                }}
                className={`flex-1 px-3 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                  mode === 'demo'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {hasLocalPassword ? 'โหมดในเครื่อง' : 'ตั้งรหัสทดลองใช้'}
              </button>
            </div>

            {mode === 'live' ? (
              <form onSubmit={handleLiveSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display font-semibold text-xl">เข้าสู่ระบบฐานข้อมูลจริง</h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    วางลิงก์ Web App URL จาก Google Apps Script และกรอกรหัสผ่านของหน่วย
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Apps Script Web App URL</span>
                  <input
                    type="url"
                    required
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">รหัสผ่าน</span>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="กรอกรหัสผ่านที่ตั้งไว้ใน Apps Script"
                      className="w-full px-3.5 py-2.5 pr-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {error && (
                  <p role="alert" className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-display font-semibold text-sm transition-colors cursor-pointer min-h-[44px]"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleDemoSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display font-semibold text-xl">
                    {hasLocalPassword ? 'ปลดล็อกโหมดทดลองใช้ในเครื่อง' : 'ตั้งรหัสผ่านสำหรับทดลองใช้งาน'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                    {hasLocalPassword
                      ? 'ข้อมูลในโหมดนี้จะเก็บอยู่ในเบราว์เซอร์นี้ชั่วคราว สามารถเปลี่ยนไปเชื่อม Google Sheet ได้ตลอดเวลา'
                      : 'ตั้งรหัสผ่านส่วนตัวของคุณเพื่อเริ่มทดสอบระบบ รายชื่อ การลา ส่งออก JPG/Excel และดูคู่มือติดตั้ง Code.gs'}
                  </p>
                </div>

                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    {hasLocalPassword ? 'รหัสผ่าน' : 'กำหนดรหัสผ่าน (อย่างน้อย 4 ตัวอักษร)'}
                  </span>
                  <div className="relative">
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={hasLocalPassword ? 'กรอกรหัสผ่าน' : 'ตั้งรหัสผ่านของคุณ'}
                      className="w-full px-3.5 py-2.5 pr-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      aria-label={showPw ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </label>

                {!hasLocalPassword && (
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-slate-700 dark:text-slate-300">ยืนยันรหัสผ่านอีกครั้ง</span>
                    <input
                      type={showPw ? 'text' : 'password'}
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="พิมพ์รหัสผ่านเดิมซ้ำอีกครั้ง"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </label>
                )}

                {error && (
                  <p role="alert" className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-display font-semibold text-sm transition-colors cursor-pointer min-h-[44px]"
                >
                  <Lock className="w-4 h-4" />
                  <span>{loading ? 'กำลังดำเนินการ…' : hasLocalPassword ? 'เข้าสู่ระบบ' : 'ตั้งรหัสผ่านและเริ่มใช้งาน'}</span>
                </button>
              </form>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
