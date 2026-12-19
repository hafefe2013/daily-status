import { useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, Download, KeyRound, Link2, LogOut, RefreshCw } from 'lucide-react';
import {
  buildAppsScriptCode,
  DEFAULT_FOLDER_ID,
  DEFAULT_SHEET_ID,
  DEFAULT_SHEET_NAME,
} from '../utils/appsScriptTemplate';
import { gasChangePassword, gasPing } from '../utils/api';
import { isValidAppsScriptUrl } from '../utils/dateUtils';
import type { AppMode } from '../types';

interface GuideSettingsViewProps {
  mode: AppMode;
  apiUrl: string;
  sessionToken: string;
  onConnectLive: (url: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSwitchToDemo: () => void;
  onUpdateDemoPassword: (currentPassword: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  onLogout: () => void;
  onToast: (msg: string) => void;
}

export function GuideSettingsView({
  mode,
  apiUrl,
  sessionToken,
  onConnectLive,
  onSwitchToDemo,
  onUpdateDemoPassword,
  onLogout,
  onToast,
}: GuideSettingsViewProps) {
  const [sheetId, setSheetId] = useState(DEFAULT_SHEET_ID);
  const [folderId, setFolderId] = useState(DEFAULT_FOLDER_ID);
  const [sheetName, setSheetName] = useState(DEFAULT_SHEET_NAME);
  const [copiedCode, setCopiedCode] = useState(false);

  const [urlInput, setUrlInput] = useState(apiUrl);
  const [connectPw, setConnectPw] = useState('');
  const [pingResult, setPingResult] = useState('');
  const [pinging, setPinging] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectErr, setConnectErr] = useState('');

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwLoading, setPwLoading] = useState(false);
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const generatedCode = useMemo(
    () => buildAppsScriptCode(sheetId, folderId, sheetName),
    [sheetId, folderId, sheetName],
  );

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopiedCode(true);
      onToast('คัดลอกโค้ด Code.gs เรียบร้อยแล้ว');
      setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      onToast('คัดลอกไม่สำเร็จ กรุณากด “ดาวน์โหลด Code.gs” แทน');
    }
  }

  function handleDownloadCode() {
    const blob = new Blob([generatedCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Code.gs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    onToast('ดาวน์โหลดไฟล์ Code.gs แล้ว');
  }

  async function handlePing() {
    setPingResult('');
    setConnectErr('');
    if (!isValidAppsScriptUrl(urlInput)) {
      setConnectErr('URL ต้องขึ้นต้นด้วย https://script.google.com/ และลงท้ายด้วย /exec');
      return;
    }
    setPinging(true);
    try {
      const res = await gasPing(urlInput);
      if (res.ok) {
        setPingResult(
          res.configured
            ? 'เชื่อมต่อสำเร็จ! ระบบตั้งรหัสผ่านใน Apps Script พร้อมใช้งานแล้ว'
            : 'เชื่อมต่อได้แล้ว แต่ยังไม่ได้รัน setupPassword() เพื่อตั้งรหัสผ่านใน Apps Script',
        );
      } else {
        setConnectErr(res.error || 'ตรวจสอบการเชื่อมต่อไม่สำเร็จ');
      }
    } catch (err) {
      setConnectErr(err instanceof Error ? err.message : 'ไม่สามารถติดต่อ URL นี้ได้');
    } finally {
      setPinging(false);
    }
  }

  async function handleConnectSubmit(e: FormEvent) {
    e.preventDefault();
    setConnectErr('');
    setPingResult('');
    if (!isValidAppsScriptUrl(urlInput)) {
      setConnectErr('URL ต้องขึ้นต้นด้วย https://script.google.com/ และลงท้ายด้วย /exec');
      return;
    }
    if (!connectPw) {
      setConnectErr('กรุณากรอกรหัสผ่านที่ตั้งไว้ใน Apps Script');
      return;
    }
    setConnecting(true);
    try {
      const res = await onConnectLive(urlInput.trim(), connectPw);
      if (!res.ok) {
        setConnectErr(res.error || 'เข้าสู่ระบบไม่สำเร็จ');
      } else {
        setConnectPw('');
        onToast('เชื่อมต่อ Google Sheet และ Google Drive สำเร็จแล้ว');
      }
    } finally {
      setConnecting(false);
    }
  }

  async function handlePasswordChange(e: FormEvent) {
    e.preventDefault();
    setPwMessage(null);
    const minLen = mode === 'live' ? 6 : 4;
    if (newPw.trim().length < minLen) {
      setPwMessage({ ok: false, text: `รหัสผ่านใหม่ต้องมีอย่างน้อย ${minLen} ตัวอักษร` });
      return;
    }
    if (newPw.trim() !== confirmPw.trim()) {
      setPwMessage({ ok: false, text: 'รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน' });
      return;
    }
    setPwLoading(true);
    try {
      if (mode === 'live') {
        const res = await gasChangePassword(apiUrl, sessionToken, curPw, newPw.trim());
        if (!res.ok) {
          setPwMessage({ ok: false, text: res.error || 'เปลี่ยนรหัสผ่านไม่สำเร็จ' });
          return;
        }
      } else {
        const res = await onUpdateDemoPassword(curPw, newPw.trim());
        if (!res.ok) {
          setPwMessage({ ok: false, text: res.error || 'เปลี่ยนรหัสผ่านไม่สำเร็จ' });
          return;
        }
      }
      setCurPw('');
      setNewPw('');
      setConfirmPw('');
      setPwMessage({ ok: true, text: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' });
    } catch (err) {
      setPwMessage({ ok: false, text: err instanceof Error ? err.message : 'เกิดข้อผิดพลาด' });
    } finally {
      setPwLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-2xl tracking-tight m-0">คู่มือการติดตั้ง &amp; ตั้งค่า</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-0">
            สถานะปัจจุบัน:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {mode === 'live' ? 'เชื่อมต่อ Google Sheet / Drive จริงแล้ว' : 'โหมดทดลองใช้ในเครื่อง'}
            </strong>
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium cursor-pointer min-h-[40px]"
        >
          <LogOut className="w-4 h-4" />
          <span>ออกจากระบบ / ล็อกหน้าจอ</span>
        </button>
      </div>

      {/* Live Connection Form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-semibold text-lg m-0 flex items-center gap-2">
            <Link2 className="w-5 h-5 text-blue-700 dark:text-blue-400" />
            <span>เชื่อมต่อ Google Apps Script Web App</span>
          </h2>
          {mode === 'live' && (
            <button
              type="button"
              onClick={onSwitchToDemo}
              className="text-sm text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
            >
              สลับกลับไปโหมดทดลองใช้
            </button>
          )}
        </div>

        <form onSubmit={handleConnectSubmit} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
          <label className="flex flex-col gap-1.5 text-sm sm:col-span-2">
            <span className="font-medium text-slate-700 dark:text-slate-300">Apps Script Web App URL (ลงท้ายด้วย /exec)</span>
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">รหัสผ่าน (ตามที่ตั้งใน Apps Script)</span>
            <input
              type="password"
              value={connectPw}
              onChange={(e) => setConnectPw(e.target.value)}
              placeholder="กรอกรหัสผ่าน"
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            />
          </label>

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-2.5">
            <button
              type="submit"
              disabled={connecting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-display font-semibold text-sm cursor-pointer min-h-[40px]"
            >
              <Link2 className="w-4 h-4" />
              <span>{connecting ? 'กำลังเชื่อมต่อ…' : 'เชื่อมต่อและโหลดข้อมูลจริง'}</span>
            </button>
            <button
              type="button"
              disabled={pinging}
              onClick={handlePing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium cursor-pointer min-h-[40px]"
            >
              <RefreshCw className={`w-4 h-4 ${pinging ? 'animate-spin' : ''}`} />
              <span>ทดสอบลิงก์ API</span>
            </button>
          </div>
        </form>

        {pingResult && (
          <p className="text-sm text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3.5 py-2.5 m-0">
            {pingResult}
          </p>
        )}
        {connectErr && (
          <p className="text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3.5 py-2.5 m-0">
            {connectErr}
          </p>
        )}
      </section>

      {/* Step-by-step instructions */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <h2 className="font-display font-semibold text-lg m-0">วิธีทำทีละขั้นตอน (Google Sheets + Drive + GitHub Pages)</h2>

        <ol className="space-y-4 text-sm leading-relaxed text-slate-700 dark:text-slate-300 pl-5 m-0">
          <li>
            <strong className="text-slate-900 dark:text-slate-100">เตรียม Sheet ID และ Folder ID</strong> — กรอกค่าของคุณในช่องด้านล่าง (ใส่ค่าเดิมของคุณไว้ให้แล้ว) ระบบจะอัปเดตโค้ด <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">Code.gs</code> ให้อัตโนมัติ
          </li>
          <li>
            <strong className="text-slate-900 dark:text-slate-100">นำโค้ดไปวางใน Google Apps Script</strong> — เปิด Google Sheet ของคุณ → เมนู <strong>Extensions (ส่วนขยาย) → Apps Script</strong> → ลบโค้ดเดิมในไฟล์ <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">Code.gs</code> แล้ววางโค้ดที่คัดลอกจากด้านล่าง → กด <strong>Save</strong>
          </li>
          <li>
            <strong className="text-slate-900 dark:text-slate-100">อนุญาตสิทธิ์เข้าถึง Sheets และ Drive</strong> — เลือกฟังก์ชัน <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">authorizeAll</code> ด้านบนแล้วกด <strong>Run</strong> → กดยืนยันสิทธิ์ (Review permissions → Allow) จน Execution log ขึ้นคำว่า <em>OK</em>
          </li>
          <li>
            <strong className="text-slate-900 dark:text-slate-100">ตั้งรหัสผ่านเข้าระบบ (แบบปลอดภัย)</strong> — กดไอคอนฟันเฟือง <strong>Project Settings → Script Properties → Add script property</strong> ใส่ Property: <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">INITIAL_PASSWORD</code> และ Value เป็นรหัสผ่านที่ต้องการ (อย่างน้อย 6 ตัวอักษร) → กด Save → กลับไปที่ Editor เลือกฟังก์ชัน <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">setupPassword</code> แล้วกด <strong>Run</strong> (ระบบจะเข้ารหัสแบบ SHA-256 + Salt แล้วลบรหัสเริ่มต้นทิ้งให้อัตโนมัติ)
          </li>
          <li>
            <strong className="text-slate-900 dark:text-slate-100">Deploy เป็น Web App</strong> — กดปุ่ม <strong>Deploy → New deployment</strong> → เลือกประเภท <strong>Web app</strong> → ตั้งค่า <em>Execute as:</em> <strong>Me</strong> และ <em>Who has access:</em> <strong>Anyone</strong> → กด <strong>Deploy</strong> แล้วคัดลอกลิงก์ที่ลงท้ายด้วย <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">/exec</code>
          </li>
          <li>
            <strong className="text-slate-900 dark:text-slate-100">Publish ขึ้น GitHub Pages</strong> — ซิงก์โปรเจกต์นี้ขึ้น GitHub (ในรีโปมีไฟล์ <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">.github/workflows/deploy.yml</code> พร้อมใช้งานแล้ว) → เข้าที่หน้า GitHub Repo → <strong>Settings → Pages</strong> → ตรง Source เลือก <strong>GitHub Actions</strong> → รอ Deploy เสร็จก็เปิดลิงก์เว็บใช้งานได้เลย จากนั้นกรอก Web App URL และรหัสผ่านด้านบนเพื่อเริ่มบันทึกข้อมูลลง Google Sheet ทันทีครับ
          </li>
        </ol>

        {/* Code.gs customizer */}
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
              <span>Google Sheet ID</span>
              <input
                type="text"
                value={sheetId}
                onChange={(e) => setSheetId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
              <span>Google Drive Folder ID</span>
              <input
                type="text"
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs font-mono"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
              <span>ชื่อแท็บในชีต (Sheet Name)</span>
              <input
                type="text"
                value={sheetName}
                onChange={(e) => setSheetName(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              ไฟล์ API พร้อมวาง: <code className="font-mono text-xs">apps-script/Code.gs</code>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium cursor-pointer min-h-[38px]"
              >
                {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCode ? 'คัดลอกแล้ว' : 'คัดลอก Code.gs'}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadCode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium cursor-pointer min-h-[38px]"
              >
                <Download className="w-4 h-4" />
                <span>ดาวน์โหลด</span>
              </button>
            </div>
          </div>

          <pre className="w-full max-h-72 overflow-auto p-4 rounded-xl bg-slate-950 text-slate-100 text-xs leading-relaxed font-mono m-0">
            <code>{generatedCode}</code>
          </pre>
        </div>
      </section>

      {/* Change Password */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display font-semibold text-lg m-0 flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-blue-700 dark:text-blue-400" />
          <span>เปลี่ยนรหัสผ่าน ({mode === 'live' ? 'บันทึกบน Google Apps Script' : 'โหมดทดลองใช้ในเครื่อง'})</span>
        </h2>

        <form onSubmit={handlePasswordChange} className="grid sm:grid-cols-3 gap-4 items-end">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">รหัสผ่านปัจจุบัน</span>
            <input
              type="password"
              required
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">รหัสผ่านใหม่</span>
            <input
              type="password"
              required
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-slate-700 dark:text-slate-300">ยืนยันรหัสผ่านใหม่</span>
            <input
              type="password"
              required
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            />
          </label>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={pwLoading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 font-display font-semibold text-sm disabled:opacity-60 cursor-pointer min-h-[40px]"
            >
              <span>{pwLoading ? 'กำลังบันทึก…' : 'บันทึกรหัสผ่านใหม่'}</span>
            </button>
          </div>
        </form>

        {pwMessage && (
          <p
            className={`text-sm rounded-lg px-3.5 py-2.5 m-0 border ${
              pwMessage.ok
                ? 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-900'
                : 'text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-900'
            }`}
          >
            {pwMessage.text}
          </p>
        )}
      </section>
    </div>
  );
}
