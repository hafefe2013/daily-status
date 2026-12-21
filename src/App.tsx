/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Moon, Sun } from 'lucide-react';
import {
  DEFAULT_TITLE,
  type AppMode,
  type AppTab,
  type LeaveRecord,
  type LeaveType,
  type RemoteState,
  type ReportPayload,
  type StaffRow,
  type StatusKey,
} from './types';
import {
  gasDeletePhoto,
  gasGetPhotos,
  gasGetState,
  gasLogin,
  gasLogout,
  gasSaveExport,
  gasSaveState,
  gasUploadPhoto,
  hashLocalPassword,
  verifyLocalPassword,
} from './utils/api';
import { hydrateRowsFromPhotoCache, removePhotoFromCache, savePhotosToCache } from './utils/photoCache';
import { addDays, todayYmd, uid } from './utils/dateUtils';
import { AuthScreen } from './components/AuthScreen';
import { ReportView } from './components/ReportView';
import { LeaveView } from './components/LeaveView';
import { GuideSettingsView } from './components/GuideSettingsView';
import { InfographicModal } from './components/InfographicModal';

const UI_KEY = 'daily-status-report-ui-v2';
const DEMO_DATA_KEY = 'daily-status-report-demo-data-v2';
const DEMO_AUTH_KEY = 'daily-status-report-demo-auth-v2';

interface UiPrefs {
  date?: string;
  followToday?: boolean;
  tab?: AppTab;
  theme?: 'light' | 'dark';
  apiUrl?: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function createSampleData(): { rows: StaffRow[]; leaves: LeaveRecord[] } {
  const t = todayYmd();
  const samplePeople: Array<[string, string]> = [
    ['นาย กนก ศรีสมุทร', 'กราฟิกดีไซเนอร์'],
    ['นางสาว ขนิษฐา แสงจันทร์', 'ฝ่ายบุคคล'],
    ['นาย คฑาวุธ ใจดี', 'วิศวกร'],
    ['นางสาว จารุวรรณ พรมมี', 'การตลาด'],
    ['นาย ชัยวัฒน์ ยิ่งเจริญ', 'ไอที'],
  ];
  const rows: StaffRow[] = samplePeople.map(([name, pos]) => ({ id: uid(), name, pos }));
  const leaves: LeaveRecord[] = [
    { id: uid(), pid: rows[1].id, type: 'sick', from: t, to: t, note: '', pname: rows[1].name, ppos: rows[1].pos },
    {
      id: uid(),
      pid: rows[3].id,
      type: 'personal',
      from: t,
      to: addDays(t, 1),
      note: 'ติดต่อธุระส่วนตัว',
      pname: rows[3].name,
      ppos: rows[3].pos,
    },
  ];
  return { rows, leaves };
}

function buildPayload(title: string, rows: StaffRow[], leaves: LeaveRecord[]): ReportPayload {
  const snappedLeaves = leaves.map((l) => {
    const person = rows.find((r) => r.id === l.pid);
    return {
      id: l.id,
      pid: l.pid,
      type: l.type,
      from: l.from,
      to: l.to,
      note: l.note || '',
      pname: person ? person.name : l.pname || '',
      ppos: person ? person.pos : l.ppos || '',
    };
  });
  return {
    title,
    rows: rows.map((r) => ({ id: r.id, name: r.name || '', pos: r.pos || '', photoId: r.photoId || '' })),
    leaves: snappedLeaves,
  };
}

export default function App() {
  const initialPrefs = useRef<UiPrefs>(readJson<UiPrefs>(UI_KEY, {}));
  const initialDemoAuth = useRef<{ salt: string; hash: string } | null>(
    readJson<{ salt: string; hash: string } | null>(DEMO_AUTH_KEY, null),
  );

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (initialPrefs.current.theme) return initialPrefs.current.theme === 'dark';
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  });

  // เก็บ Session Token ในหน่วยความจำ React เท่านั้น (ไม่เก็บใน localStorage / sessionStorage)
  const [unlocked, setUnlocked] = useState(false);
  const [mode, setMode] = useState<AppMode>('demo');
  const [apiUrl, setApiUrl] = useState(initialPrefs.current.apiUrl || '');
  const [sessionToken, setSessionToken] = useState('');
  const [demoAuth, setDemoAuth] = useState<{ salt: string; hash: string } | null>(initialDemoAuth.current);

  const [tab, setTab] = useState<AppTab>(initialPrefs.current.tab || 'report');
  const [date, setDate] = useState<string>(
    initialPrefs.current.followToday !== false ? todayYmd() : initialPrefs.current.date || todayYmd(),
  );
  const [followToday, setFollowToday] = useState<boolean>(initialPrefs.current.followToday !== false);

  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [rev, setRev] = useState(0);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [syncText, setSyncText] = useState('');
  const [syncErr, setSyncErr] = useState(false);

  const [toastState, setToastState] = useState<{ msg: string; hasUndo: boolean } | null>(null);
  const undoRef = useRef<(() => void) | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);
  const pendingSaveRef = useRef(false);
  const latestRef = useRef({ title, rows, leaves, rev, mode, apiUrl, sessionToken });

  useEffect(() => {
    latestRef.current = { title, rows, leaves, rev, mode, apiUrl, sessionToken };
  }, [title, rows, leaves, rev, mode, apiUrl, sessionToken]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  // บันทึกเฉพาะค่าตั้งค่า UI (ไม่รวมรหัสผ่านหรือ token)
  useEffect(() => {
    writeJson(UI_KEY, {
      date,
      followToday,
      tab,
      theme: isDark ? 'dark' : 'light',
      apiUrl,
    } satisfies UiPrefs);
  }, [date, followToday, tab, isDark, apiUrl]);

  // อัปเดตวันที่อัตโนมัติเมื่อข้ามเที่ยงคืน
  useEffect(() => {
    const id = window.setInterval(() => {
      if (followToday) {
        const now = todayYmd();
        setDate((prev) => (prev !== now ? now : prev));
      }
    }, 60000);
    return () => window.clearInterval(id);
  }, [followToday]);

  const showToast = useCallback((msg: string, undoFn?: () => void) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    undoRef.current = undoFn || null;
    setToastState({ msg, hasUndo: Boolean(undoFn) });
    const ms = undoFn ? 7000 : msg.length > 45 ? 6000 : 2800;
    toastTimerRef.current = window.setTimeout(() => {
      setToastState(null);
      undoRef.current = null;
    }, ms);
  }, []);

  const loadDemoData = useCallback(() => {
    const stored = readJson<{ title?: string; rows?: StaffRow[]; leaves?: LeaveRecord[] } | null>(
      DEMO_DATA_KEY,
      null,
    );
    if (stored && Array.isArray(stored.rows) && Array.isArray(stored.leaves)) {
      setTitle(stored.title || DEFAULT_TITLE);
      setRows(stored.rows);
      setLeaves(stored.leaves);
    } else {
      const sample = createSampleData();
      setTitle(DEFAULT_TITLE);
      setRows(sample.rows);
      setLeaves(sample.leaves);
      writeJson(DEMO_DATA_KEY, { title: DEFAULT_TITLE, ...sample });
    }
    setRev(0);
    setSyncText('');
    setSyncErr(false);
  }, []);

  const flushSave = useCallback(async () => {
    const cur = latestRef.current;
    if (cur.mode === 'demo') {
      const payload = buildPayload(cur.title, cur.rows, cur.leaves);
      const photoMap = new Map(cur.rows.map((r) => [r.id, r.photo]));
      const ok = writeJson(DEMO_DATA_KEY, {
        title: payload.title,
        rows: payload.rows.map((r) => ({ ...r, photo: photoMap.get(r.id) })),
        leaves: payload.leaves,
      });
      if (!ok) {
        setSyncText('พื้นที่เก็บข้อมูลในเบราว์เซอร์เต็ม');
        setSyncErr(true);
        showToast('พื้นที่ในเบราว์เซอร์เต็ม แนะนำให้เชื่อม Google Drive เพื่อเก็บรูปถาวร');
        return;
      }
      setSyncText('บันทึกในเครื่องแล้ว');
      setSyncErr(false);
      return;
    }

    if (!cur.apiUrl || !cur.sessionToken) return;
    if (syncingRef.current) {
      pendingSaveRef.current = true;
      return;
    }
    syncingRef.current = true;
    setSyncText('กำลังบันทึก…');
    setSyncErr(false);

    try {
      const res = await gasSaveState(cur.apiUrl, cur.sessionToken, buildPayload(cur.title, cur.rows, cur.leaves), cur.rev);
      if (res.unauthorized) {
        setSessionToken('');
        setUnlocked(false);
        showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
        return;
      }
      if (res.conflict) {
        showToast('มีผู้อื่นแก้ไขข้อมูลพร้อมกัน กำลังโหลดข้อมูลล่าสุด');
        const fresh = await gasGetState(cur.apiUrl, cur.sessionToken, false);
        if (fresh.ok && fresh.data) {
          const { rows: hydratedRows, missingIds } = hydrateRowsFromPhotoCache(fresh.data.rows || []);
          setTitle(fresh.data.title || DEFAULT_TITLE);
          setRows(hydratedRows);
          setLeaves(fresh.data.leaves || []);
          setRev(fresh.data.rev || 0);
          if (missingIds.length > 0) {
            void loadMissingPhotos(cur.apiUrl, cur.sessionToken, missingIds);
          }
        }
        return;
      }
      if (!res.ok) {
        throw new Error(res.error || 'บันทึกไม่สำเร็จ');
      }
      if (typeof res.rev === 'number') setRev(res.rev);
      setSyncText('บันทึกใน Google Sheet แล้ว');
      setSyncErr(false);
    } catch {
      setSyncText('บันทึกไม่สำเร็จ กำลังลองใหม่…');
      setSyncErr(true);
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = window.setTimeout(() => flushSave(), 5000);
    } finally {
      syncingRef.current = false;
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        void flushSave();
      }
    }
  }, [showToast]);

  const scheduleSave = useCallback(() => {
    setSyncText('รอบันทึก…');
    setSyncErr(false);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void flushSave();
    }, 700);
  }, [flushSave]);

  const photoLoadSeqRef = useRef(0);

  const loadMissingPhotos = useCallback(
    async (targetUrl: string, token: string, missingIds: string[]) => {
      if (!missingIds.length) return;
      const seq = ++photoLoadSeqRef.current;
      const chunkSize = 15;
      setSyncText(`กำลังโหลดรูปพนักงาน (${missingIds.length})…`);
      setSyncErr(false);

      for (let i = 0; i < missingIds.length; i += chunkSize) {
        if (photoLoadSeqRef.current !== seq) return;
        const batch = missingIds.slice(i, i + chunkSize);
        try {
          const res = await gasGetPhotos(targetUrl, token, batch);
          if (photoLoadSeqRef.current !== seq) return;
          if (res.unauthorized) {
            setSessionToken('');
            setUnlocked(false);
            showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
            return;
          }
          if (!res.ok) break;
          const photos = res.photos;
          if (photos && Object.keys(photos).length > 0) {
            savePhotosToCache(photos);
            setRows((prev) =>
              prev.map((r) => (r.photoId && photos[r.photoId] ? { ...r, photo: photos[r.photoId] } : r)),
            );
          }
        } catch {
          // ปล่อยผ่านถ้าเครือข่ายชั่วคราวขัดข้อง เพื่อให้ใช้งานตารางต่อได้
          break;
        }
      }

      if (photoLoadSeqRef.current === seq) {
        setSyncText('เชื่อมต่อ Google Sheet แล้ว');
        setSyncErr(false);
      }
    },
    [showToast],
  );

  const applyRemoteState = useCallback(
    (targetUrl: string, token: string, data: RemoteState) => {
      setApiUrl(targetUrl);
      setSessionToken(token);
      setMode('live');
      setRev(data.rev || 0);
      if (data.empty) {
        const sample = createSampleData();
        setTitle(DEFAULT_TITLE);
        setRows(sample.rows);
        setLeaves(sample.leaves);
        setSyncText('เชื่อมต่อ Google Sheet แล้ว');
        setSyncErr(false);
        setTimeout(() => {
          void flushSave();
        }, 50);
        return;
      }

      const { rows: hydratedRows, missingIds } = hydrateRowsFromPhotoCache(data.rows || []);
      setTitle(data.title || DEFAULT_TITLE);
      setRows(hydratedRows);
      setLeaves(data.leaves || []);
      setSyncText(missingIds.length > 0 ? 'กำลังโหลดรูปพนักงาน…' : 'เชื่อมต่อ Google Sheet แล้ว');
      setSyncErr(false);

      if (missingIds.length > 0) {
        void loadMissingPhotos(targetUrl, token, missingIds);
      }
    },
    [flushSave, loadMissingPhotos],
  );

  const loadLiveState = useCallback(
    async (
      targetUrl: string,
      token: string,
      preloaded?: RemoteState,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (preloaded) {
        applyRemoteState(targetUrl, token, preloaded);
        return { ok: true };
      }
      setLoadingRemote(true);
      try {
        const res = await gasGetState(targetUrl, token, false);
        if (res.unauthorized) {
          return { ok: false, error: res.error || 'เซสชันหมดอายุ' };
        }
        if (!res.ok || !res.data) {
          return { ok: false, error: res.error || 'โหลดข้อมูลจาก Google Sheet ไม่สำเร็จ' };
        }
        applyRemoteState(targetUrl, token, res.data);
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'เชื่อมต่อไม่สำเร็จ' };
      } finally {
        setLoadingRemote(false);
      }
    },
    [applyRemoteState],
  );

  async function handleLiveLoginSuccess(url: string, token: string, initialData?: RemoteState) {
    if (initialData) {
      applyRemoteState(url, token, initialData);
      setUnlocked(true);
      setTab('report');
      return;
    }
    const res = await loadLiveState(url, token);
    if (res.ok) {
      setUnlocked(true);
      setTab('report');
    } else {
      showToast(res.error || 'โหลดข้อมูลไม่สำเร็จ');
    }
  }

  function handleDemoLoginSuccess(newCreds?: { salt: string; hash: string }, openGuide?: boolean) {
    if (newCreds) {
      setDemoAuth(newCreds);
      writeJson(DEMO_AUTH_KEY, newCreds);
    }
    setMode('demo');
    setSessionToken('');
    loadDemoData();
    setUnlocked(true);
    setTab(openGuide ? 'guide' : 'report');
  }

  async function handleConnectLiveFromSettings(url: string, password: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const loginRes = await gasLogin(url, password, true);
      if (!loginRes.ok || !loginRes.token) {
        return { ok: false, error: loginRes.error || 'เข้าสู่ระบบไม่สำเร็จ' };
      }
      return await loadLiveState(url, loginRes.token, loginRes.data);
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'เชื่อมต่อไม่สำเร็จ' };
    }
  }

  async function handleUpdateDemoPassword(
    currentPassword: string,
    newPassword: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (demoAuth) {
      const valid = await verifyLocalPassword(currentPassword, demoAuth.salt, demoAuth.hash);
      if (!valid) return { ok: false, error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' };
    }
    const next = await hashLocalPassword(newPassword);
    setDemoAuth(next);
    writeJson(DEMO_AUTH_KEY, next);
    return { ok: true };
  }

  async function handleLogout() {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      await flushSave();
    }
    if (mode === 'live' && apiUrl && sessionToken) {
      await gasLogout(apiUrl, sessionToken);
    }
    photoLoadSeqRef.current += 1;
    setSessionToken('');
    setUnlocked(false);
    setSyncText('');
  }

  /* ---------- Data mutation handlers ---------- */

  function hasOverlap(pid: string, from: string, to: string, excludeId?: string): boolean {
    return leaves.some((l) => l.pid === pid && l.id !== excludeId && !(to < l.from || from > l.to));
  }

  function handleTitleChange(next: string) {
    setTitle(next);
    scheduleSave();
  }

  function handleDateChange(nextDate: string, shouldFollow: boolean) {
    setDate(nextDate);
    setFollowToday(shouldFollow);
  }

  function handleAddRow(): string {
    const newRow: StaffRow = { id: uid(), name: '', pos: '' };
    setRows((prev) => [...prev, newRow]);
    scheduleSave();
    return newRow.id;
  }

  function handleUpdateRow(id: string, patch: Partial<StaffRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    scheduleSave();
  }

  function handleRemoveRow(id: string) {
    const index = rows.findIndex((r) => r.id === id);
    if (index < 0) return;
    const removed = rows[index];
    setRows((prev) => prev.filter((r) => r.id !== id));
    scheduleSave();
    showToast('ลบรายชื่อแล้ว (ประวัติการลายังเก็บไว้ในสถิติ)', () => {
      setRows((prev) => {
        const next = prev.slice();
        next.splice(Math.min(index, next.length), 0, removed);
        return next;
      });
      scheduleSave();
    });
  }

  function saveDemoSnapshot(nextRows: StaffRow[]) {
    const cur = latestRef.current;
    const payload = buildPayload(cur.title, nextRows, cur.leaves);
    const photoMap = new Map(nextRows.map((r) => [r.id, r.photo]));
    const ok = writeJson(DEMO_DATA_KEY, {
      title: payload.title,
      rows: payload.rows.map((r) => ({ ...r, photo: photoMap.get(r.id) })),
      leaves: payload.leaves,
    });
    if (!ok) {
      setSyncText('พื้นที่เก็บข้อมูลในเบราว์เซอร์เต็ม');
      setSyncErr(true);
      showToast('พื้นที่ในเบราว์เซอร์เต็ม แนะนำให้เชื่อม Google Drive เพื่อเก็บรูปถาวร');
      return false;
    }
    setSyncText('บันทึกในเครื่องแล้ว');
    setSyncErr(false);
    return true;
  }

  async function handleUploadPhoto(pid: string, dataUrl: string, oldId: string) {
    const target = rows.find((r) => r.id === pid);
    const prevPhoto = target?.photo;
    const prevPhotoId = target?.photoId;

    const previewRows = rows.map((r) => (r.id === pid ? { ...r, photo: dataUrl } : r));
    setRows(previewRows);
    latestRef.current = { ...latestRef.current, rows: previewRows };

    if (mode !== 'live') {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (saveDemoSnapshot(previewRows)) {
        showToast('บันทึกรูปภาพเรียบร้อยแล้ว');
      }
      return;
    }

    setSyncText('กำลังอัปโหลดรูป…');
    setSyncErr(false);
    try {
      const res = await gasUploadPhoto(apiUrl, sessionToken, pid, dataUrl, oldId);
      if (res.unauthorized) {
        setSessionToken('');
        setUnlocked(false);
        showToast('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
        return;
      }
      if (!res.ok || !res.fileId) {
        throw new Error(res.error || 'อัปโหลดรูปไม่สำเร็จ');
      }

      const nextRows = latestRef.current.rows.map((r) =>
        r.id === pid ? { ...r, photoId: res.fileId, photo: dataUrl } : r,
      );
      setRows(nextRows);
      latestRef.current = { ...latestRef.current, rows: nextRows };
      savePhotosToCache({ [res.fileId]: dataUrl });
      if (oldId && oldId !== res.fileId) removePhotoFromCache(oldId);

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (typeof res.rev === 'number') {
        // Code.gs เวอร์ชันใหม่บันทึก photoId ลงชีตให้เรียบร้อยแล้ว
        setRev(res.rev);
        latestRef.current = { ...latestRef.current, rev: res.rev };
      } else {
        // รองรับ Code.gs เวอร์ชันเดิม: บันทึก photoId ลงชีตทันทีไม่รอ debounce
        const cur = latestRef.current;
        const saveRes = await gasSaveState(
          cur.apiUrl,
          cur.sessionToken,
          buildPayload(cur.title, nextRows, cur.leaves),
          cur.rev,
        );
        if (saveRes.ok && typeof saveRes.rev === 'number') {
          setRev(saveRes.rev);
          latestRef.current = { ...latestRef.current, rev: saveRes.rev };
        }
      }

      setSyncText('บันทึกรูปใน Google Drive และ Google Sheet แล้ว');
      setSyncErr(false);
      showToast('อัปโหลดและบันทึกรูปภาพเรียบร้อยแล้ว');
    } catch (err) {
      const rolledBack = latestRef.current.rows.map((r) =>
        r.id === pid ? { ...r, photo: prevPhoto, photoId: prevPhotoId } : r,
      );
      setRows(rolledBack);
      latestRef.current = { ...latestRef.current, rows: rolledBack };
      setSyncText('อัปโหลดรูปไม่สำเร็จ');
      setSyncErr(true);
      throw err;
    }
  }

  async function handleDeletePhoto(pid: string, photoId: string) {
    const nextRows = rows.map((r) => (r.id === pid ? { ...r, photo: undefined, photoId: undefined } : r));
    setRows(nextRows);
    latestRef.current = { ...latestRef.current, rows: nextRows };

    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }

    if (mode !== 'live') {
      saveDemoSnapshot(nextRows);
      showToast('ลบรูปภาพแล้ว');
      return;
    }

    await flushSave();
    if (photoId) {
      removePhotoFromCache(photoId);
      try {
        await gasDeletePhoto(apiUrl, sessionToken, photoId);
      } catch {
        // ข้อมูลแถวอัปเดตแล้ว
      }
    }
    showToast('ลบรูปภาพแล้ว');
  }

  function handleSetStatus(pid: string, nextStatus: StatusKey) {
    const existing = leaves.find((l) => l.pid === pid && l.from <= date && date <= l.to);
    const prevLeaves = leaves;
    const person = rows.find((r) => r.id === pid);

    if (nextStatus === 'work') {
      if (!existing) return;
      let nextLeaves: LeaveRecord[];
      if (existing.from === existing.to) {
        nextLeaves = leaves.filter((l) => l.id !== existing.id);
      } else if (date === existing.from) {
        nextLeaves = leaves.map((l) => (l.id === existing.id ? { ...l, from: addDays(date, 1) } : l));
      } else if (date === existing.to) {
        nextLeaves = leaves.map((l) => (l.id === existing.id ? { ...l, to: addDays(date, -1) } : l));
      } else {
        const rightHalf: LeaveRecord = {
          id: uid(),
          pid: existing.pid,
          type: existing.type,
          from: addDays(date, 1),
          to: existing.to,
          note: existing.note,
          pname: existing.pname,
          ppos: existing.ppos,
        };
        nextLeaves = [
          ...leaves.map((l) => (l.id === existing.id ? { ...l, to: addDays(date, -1) } : l)),
          rightHalf,
        ];
      }
      setLeaves(nextLeaves);
      scheduleSave();
      showToast('ตัดวันนี้ออกจากบันทึกการลาแล้ว', () => {
        setLeaves(prevLeaves);
        scheduleSave();
      });
      return;
    }

    if (existing) {
      setLeaves((prev) => prev.map((l) => (l.id === existing.id ? { ...l, type: nextStatus } : l)));
    } else {
      setLeaves((prev) => [
        ...prev,
        {
          id: uid(),
          pid,
          type: nextStatus,
          from: date,
          to: date,
          note: '',
          pname: person?.name || '',
          ppos: person?.pos || '',
        },
      ]);
    }
    scheduleSave();
  }

  function handleUpdateLeaveRange(leaveId: string, pid: string, from: string, rawTo: string): boolean {
    const to = rawTo < from ? from : rawTo;
    if (hasOverlap(pid, from, to, leaveId)) {
      showToast('ช่วงวันที่ซ้ำกับการลาอื่นของพนักงานคนนี้');
      return false;
    }
    setLeaves((prev) => prev.map((l) => (l.id === leaveId ? { ...l, from, to } : l)));
    scheduleSave();
    return true;
  }

  function handleUpdateLeaveNote(leaveId: string, note: string) {
    setLeaves((prev) => prev.map((l) => (l.id === leaveId ? { ...l, note } : l)));
    scheduleSave();
  }

  function handleAddLeave(pid: string, type: LeaveType, from: string, to: string, note: string): boolean {
    if (hasOverlap(pid, from, to)) {
      showToast('ช่วงวันที่ซ้ำกับการลาที่บันทึกไว้แล้ว');
      return false;
    }
    const person = rows.find((r) => r.id === pid);
    setLeaves((prev) => [
      ...prev,
      { id: uid(), pid, type, from, to, note, pname: person?.name || '', ppos: person?.pos || '' },
    ]);
    scheduleSave();
    showToast(from > todayYmd() ? 'บันทึกแล้ว จะเปลี่ยนสถานะเป็นลาอัตโนมัติเมื่อถึงวัน' : 'บันทึกการลาแล้ว');
    return true;
  }

  function handleRemoveLeave(id: string) {
    const prevLeaves = leaves;
    setLeaves((prev) => prev.filter((l) => l.id !== id));
    scheduleSave();
    showToast('ลบรายการลาแล้ว (สถิติปรับตาม)', () => {
      setLeaves(prevLeaves);
      scheduleSave();
    });
  }

  async function handleSaveExportToDrive(dataUrl: string, filename: string): Promise<{ url?: string }> {
    const res = await gasSaveExport(apiUrl, sessionToken, dataUrl, filename);
    if (!res.ok) throw new Error(res.error || 'บันทึกสำเนาไม่สำเร็จ');
    return { url: res.url };
  }

  if (!unlocked) {
    return (
      <AuthScreen
        initialApiUrl={apiUrl}
        hasLocalPassword={Boolean(demoAuth)}
        localSalt={demoAuth?.salt || ''}
        localHash={demoAuth?.hash || ''}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onLiveLoginSuccess={handleLiveLoginSuccess}
        onDemoLoginSuccess={handleDemoLoginSuccess}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar Contract: Brand title — Nav links — Theme & Lock action */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <span className="font-display font-bold text-base sm:text-lg tracking-tight whitespace-nowrap shrink-0">
            รายงานสถานภาพ
          </span>

          <nav aria-label="หัวข้อหลัก" className="flex items-center gap-1 sm:gap-6 overflow-x-auto">
            {(
              [
                ['report', 'รายงานประจำวัน'],
                ['leave', 'บันทึกการลา'],
                ['guide', 'คู่มือ & ตั้งค่า'],
              ] as Array<[AppTab, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-current={tab === key ? 'page' : undefined}
                className={`px-2 sm:px-0 py-1.5 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  tab === key
                    ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((v) => !v)}
              aria-label={isDark ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด'}
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors cursor-pointer"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="ล็อกหน้าจอ / ออกจากระบบ"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-white transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">ล็อก</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {loadingRemote ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl py-20 text-center text-sm text-slate-600 dark:text-slate-400">
            กำลังโหลดข้อมูลจาก Google Sheet…
          </div>
        ) : tab === 'report' ? (
          <ReportView
            title={title}
            date={date}
            rows={rows}
            leaves={leaves}
            isLive={mode === 'live'}
            onTitleChange={handleTitleChange}
            onDateChange={handleDateChange}
            onAddRow={handleAddRow}
            onUpdateRow={handleUpdateRow}
            onRemoveRow={handleRemoveRow}
            onUploadPhoto={handleUploadPhoto}
            onDeletePhoto={handleDeletePhoto}
            onSetStatus={handleSetStatus}
            onUpdateLeaveRange={handleUpdateLeaveRange}
            onUpdateLeaveNote={handleUpdateLeaveNote}
            onOpenExport={() => setExportOpen(true)}
            onToast={(m) => showToast(m)}
          />
        ) : tab === 'leave' ? (
          <LeaveView
            title={title}
            rows={rows}
            leaves={leaves}
            isLive={mode === 'live'}
            onSaveToDrive={handleSaveExportToDrive}
            onAddLeave={handleAddLeave}
            onRemoveLeave={handleRemoveLeave}
            onToast={(m) => showToast(m)}
          />
        ) : (
          <GuideSettingsView
            mode={mode}
            apiUrl={apiUrl}
            sessionToken={sessionToken}
            onConnectLive={handleConnectLiveFromSettings}
            onSwitchToDemo={() => {
              setMode('demo');
              setSessionToken('');
              loadDemoData();
              showToast('สลับเป็นโหมดทดลองใช้ในเครื่องแล้ว');
            }}
            onUpdateDemoPassword={handleUpdateDemoPassword}
            onLogout={handleLogout}
            onToast={(m) => showToast(m)}
          />
        )}
      </main>

      <footer className="max-w-6xl mx-auto px-4 sm:px-6 pb-8 pt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          {mode === 'live' ? 'เชื่อมต่อ Google Sheets & Google Drive' : 'โหมดทดลองใช้ (เก็บข้อมูลในเบราว์เซอร์)'}
        </span>
        {syncText && (
          <span className={syncErr ? 'text-red-600 dark:text-red-400 font-medium' : ''}>{syncText}</span>
        )}
      </footer>

      <InfographicModal
        open={exportOpen}
        title={title}
        date={date}
        rows={rows}
        leaves={leaves}
        isLive={mode === 'live'}
        onSaveToDrive={handleSaveExportToDrive}
        onClose={() => setExportOpen(false)}
        onToast={(m) => showToast(m)}
      />

      {toastState && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-5 z-50 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-xl px-4 py-2.5 shadow-lg flex items-center gap-4 max-w-[calc(100%-2rem)] text-sm"
        >
          <span>{toastState.msg}</span>
          {toastState.hasUndo && (
            <button
              type="button"
              onClick={() => {
                undoRef.current?.();
                undoRef.current = null;
                setToastState(null);
              }}
              className="font-bold underline cursor-pointer whitespace-nowrap"
            >
              เลิกทำ
            </button>
          )}
        </div>
      )}
    </div>
  );
}
