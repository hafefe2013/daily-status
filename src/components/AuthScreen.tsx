import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, Moon, Settings2, Sun } from 'lucide-react';
import { gasLogin, hashLocalPassword, verifyLocalPassword } from '../utils/api';
import { isValidAppsScriptUrl } from '../utils/dateUtils';

import type { RemoteState } from '../types';

interface AuthScreenProps {
  initialApiUrl: string;
  hasLocalPassword: boolean;
  localSalt: string;
  localHash: string;
  isDark: boolean;
  onToggleTheme: () => void;
  onLiveLoginSuccess: (apiUrl: string, token: string, initialData?: RemoteState) => void;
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
  const [mode, setMode] = useState<'live' | 'demo'>('live');
  const [apiUrl, setApiUrl] = useState(initialApiUrl);
  const [showUrlField, setShowUrlField] = useState(!initialApiUrl);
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
      setShowUrlField(true);
      setError('กรุณาใส่ลิงก์ Google Apps Script ที่ลงท้ายด้วย /exec');
      return;
    }
    if (!password) {
      setError('กรุณากรอกรหัสผ่าน');
      return;
    }
    setLoading(true);
    try {
      const res = await gasLogin(trimmedUrl, password, true);
      if (!res.ok || !res.token) {
        setError(res.error || 'รหัสผ่านไม่ถูกต้อง');
        return;
      }
      onLiveLoginSuccess(trimmedUrl, res.token, res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อได้');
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
      setError('กรุณากรอกรหัสผ่าน');
      return;
    }
    setLoading(true);
    try {
      const ok = await verifyLocalPassword(password, localSalt, localHash);
      if (!ok) {
        setError('รหัสผ่านไม่ถูกต้อง');
        return;
      }
      onDemoLoginSuccess(undefined, false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <div className="w-full flex justify-end p-4 sm:p-6">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
          className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <main className="flex-1 flex items-center justify-center px-4 pb-16">
        <div className="w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-8 shadow-sm">
          <div className="text-center space-y-2 mb-7">
            <div className="mx-auto w-11 h-11 rounded-xl bg-blue-700 text-white flex items-center justify-center mb-3">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="font-display font-bold text-xl tracking-tight m-0">
              รายงานสถานภาพประจำวัน
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 m-0">
              {mode === 'live'
                ? 'กรุณากรอกรหัสผ่านเพื่อเข้าสู่ระบบ'
                : hasLocalPassword
                  ? 'เข้าสู่ระบบโหมดทดลองใช้ในเครื่อง'
                  : 'ตั้งรหัสผ่านสำหรับทดลองใช้งาน'}
            </p>
          </div>

          {mode === 'live' ? (
            <form onSubmit={handleLiveSubmit} className="space-y-4">
              {showUrlField && (
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                    ลิงก์ Google Apps Script
                  </span>
                  <input
                    type="url"
                    required
                    value={apiUrl}
                    onChange={(e) => setApiUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
              )}

              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">รหัสผ่าน</span>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    autoFocus={!showUrlField}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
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
                <p
                  role="alert"
                  className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2 m-0"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-display font-semibold text-sm transition-colors cursor-pointer min-h-[44px]"
              >
                {loading ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}
              </button>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => setShowUrlField((v) => !v)}
                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>{showUrlField ? 'ซ่อนลิงก์ API' : 'เปลี่ยนลิงก์ Google Sheet'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('demo');
                    setError('');
                    setPassword('');
                    setConfirmPassword('');
                  }}
                  className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  โหมดทดลองใช้
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleDemoSubmit} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  {hasLocalPassword ? 'รหัสผ่าน' : 'ตั้งรหัสผ่าน (อย่างน้อย 4 ตัว)'}
                </span>
                <div className="relative">
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    autoFocus
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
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
                  <span className="text-sm font-medium text-slate-700 dark:text-slate-300">ยืนยันรหัสผ่าน</span>
                  <input
                    type={showPw ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </label>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2 m-0"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-display font-semibold text-sm transition-colors cursor-pointer min-h-[44px]"
              >
                {loading ? 'กำลังดำเนินการ…' : 'เข้าสู่ระบบ'}
              </button>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => {
                    setMode('live');
                    setError('');
                    setPassword('');
                  }}
                  className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  ← กลับไปเข้าสู่ระบบหลัก
                </button>
                <button
                  type="button"
                  onClick={() => onDemoLoginSuccess(undefined, true)}
                  className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                >
                  คู่มือติดตั้ง
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
