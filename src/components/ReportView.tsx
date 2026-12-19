import { useRef, useState } from 'react';
import { Camera, Copy, ImageDown, Plus, Search, Trash2, X } from 'lucide-react';
import {
  STATUS_META,
  STATUS_ORDER,
  type LeaveRecord,
  type StaffRow,
  type StatusKey,
} from '../types';
import {
  addDays,
  cropPhotoToDataUrl,
  diffDays,
  isValidHttpsUrl,
  thaiDate,
  todayYmd,
} from '../utils/dateUtils';
import { InfographicAvatarFallback, StatusIcon } from './StatusIcon';

function normalizePhotoSrc(src?: string): string {
  if (!src) return '';
  const trimmed = src.trim();
  if (trimmed.startsWith('data:')) {
    // หาก Google Drive คืน MIME เป็น application/octet-stream ให้แปลงเป็น image/jpeg เพื่อให้เบราว์เซอร์แสดงภาพได้
    if (/^data:image\//i.test(trimmed)) return trimmed;
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx > 0) {
      return `data:image/jpeg;base64,${trimmed.slice(commaIdx + 1)}`;
    }
    return '';
  }
  return isValidHttpsUrl(trimmed) ? trimmed : '';
}

interface ReportViewProps {
  title: string;
  date: string;
  rows: StaffRow[];
  leaves: LeaveRecord[];
  isLive: boolean;
  onTitleChange: (title: string) => void;
  onDateChange: (date: string, followToday: boolean) => void;
  onAddRow: () => string;
  onUpdateRow: (id: string, patch: Partial<StaffRow>) => void;
  onRemoveRow: (id: string) => void;
  onUploadPhoto: (pid: string, dataUrl: string, oldId: string) => Promise<void>;
  onDeletePhoto: (pid: string, photoId: string) => Promise<void>;
  onSetStatus: (pid: string, nextStatus: StatusKey) => void;
  onUpdateLeaveRange: (leaveId: string, pid: string, from: string, to: string) => boolean;
  onUpdateLeaveNote: (leaveId: string, note: string) => void;
  onOpenExport: () => void;
  onToast: (msg: string) => void;
}

export function ReportView({
  title,
  date,
  rows,
  leaves,
  isLive,
  onTitleChange,
  onDateChange,
  onAddRow,
  onUpdateRow,
  onRemoveRow,
  onUploadPhoto,
  onDeletePhoto,
  onSetStatus,
  onUpdateLeaveRange,
  onUpdateLeaveNote,
  onOpenExport,
  onToast,
}: ReportViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StatusKey>('all');
  const [copyFallback, setCopyFallback] = useState('');
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, boolean>>({});
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});
  const nameInputs = useRef<Record<string, HTMLInputElement | null>>({});

  function leaveOn(pid: string, targetDate: string): LeaveRecord | undefined {
    return leaves.find((l) => l.pid === pid && l.from <= targetDate && targetDate <= l.to);
  }

  const counts: Record<StatusKey, number> = { work: 0, sick: 0, personal: 0, official: 0 };
  rows.forEach((r) => {
    const lv = leaveOn(r.id, date);
    counts[lv ? lv.type : 'work'] += 1;
  });

  // แจ้งเตือนคนที่ถึงวันลาหรือกลับปฏิบัติงานวันนี้
  const personName = (l: LeaveRecord) =>
    rows.find((x) => x.id === l.pid)?.name || l.pname || '-';
  const startedToday = leaves.filter((l) => l.from === date).map(personName);
  const returnedToday = leaves.filter((l) => addDays(l.to, 1) === date).map(personName);
  const autoNotes: string[] = [];
  if (startedToday.length) {
    autoNotes.push(`ถึงวันลาแล้ว (เปลี่ยนสถานะอัตโนมัติ): ${startedToday.join(', ')}`);
  }
  if (returnedToday.length) {
    autoNotes.push(`ครบวันลาแล้ว กลับมาปฏิบัติงาน: ${returnedToday.join(', ')}`);
  }

  const filteredRows = rows.filter((r) => {
    const lv = leaveOn(r.id, date);
    const st: StatusKey = lv ? lv.type : 'work';
    if (statusFilter !== 'all' && st !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return r.name.toLowerCase().includes(q) || r.pos.toLowerCase().includes(q);
  });

  function buildReportText(): string {
    const lines = [title, thaiDate(date), ''];
    rows.forEach((r, i) => {
      const lv = leaveOn(r.id, date);
      const st: StatusKey = lv ? lv.type : 'work';
      let stText = STATUS_META[st].label;
      if (st === 'work') {
        stText += ` ${STATUS_META.work.sub}`;
      } else if (lv) {
        stText += ` ${diffDays(lv.from, lv.to)} วัน`;
      }
      lines.push(`${i + 1}. ${r.name || '-'}${r.pos ? ` (${r.pos})` : ''} : ${stText}`);
      if (lv) {
        const fromStr = thaiDate(lv.from).replace(/^วัน\S+ที่ /, '');
        const toStr = thaiDate(lv.to).replace(/^วัน\S+ที่ /, '');
        lines.push(`    ตั้งแต่ ${fromStr} ถึง ${toStr}`);
        if (lv.note.trim()) {
          lines.push(`    รายละเอียด: ${lv.note.trim().replace(/\n/g, '\n      ')}`);
        }
      }
    });
    return lines.join('\n');
  }

  async function handleCopy() {
    const text = buildReportText();
    try {
      await navigator.clipboard.writeText(text);
      setCopyFallback('');
      onToast('คัดลอกข้อความรายงานแล้ว');
    } catch {
      setCopyFallback(text);
      onToast('คัดลอกอัตโนมัติไม่ได้ เลือกข้อความด้านล่างเพื่อคัดลอกเอง');
    }
  }

  async function handlePhotoSelected(r: StaffRow, file: File | undefined) {
    if (!file) return;
    setUploadingId(r.id);
    setBrokenPhotos((prev) => ({ ...prev, [r.id]: false }));
    try {
      const dataUrl = await cropPhotoToDataUrl(file);
      await onUploadPhoto(r.id, dataUrl, r.photoId || '');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'อัปโหลดรูปภาพไม่สำเร็จ');
    } finally {
      setUploadingId(null);
    }
  }

  function handleAddPerson() {
    const newId = onAddRow();
    setStatusFilter('all');
    setSearch('');
    setTimeout(() => {
      nameInputs.current[newId]?.focus();
    }, 30);
  }

  return (
    <div className="space-y-6">
      {/* Header & Date control */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <input
            type="text"
            aria-label="หัวเรื่องรายงาน"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            className="font-display font-bold text-2xl sm:text-3xl tracking-tight bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 focus:bg-slate-50 dark:focus:bg-slate-950 rounded-xl px-2 py-1 -mx-2 focus:outline-none w-full lg:max-w-2xl"
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label htmlFor="report-date" className="text-sm text-slate-600 dark:text-slate-400">
              วันที่
            </label>
            <input
              id="report-date"
              type="date"
              value={date}
              onChange={(e) => {
                if (e.target.value) onDateChange(e.target.value, false);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px] tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <button
              type="button"
              onClick={() => onDateChange(todayYmd(), true)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              วันนี้
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <p className="font-display font-semibold text-blue-700 dark:text-blue-400 text-base sm:text-lg m-0">
            {thaiDate(date)}
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            <span>
              ทั้งหมด <strong className="text-slate-900 dark:text-slate-100 font-semibold ml-1">{rows.length}</strong>
            </span>
            {STATUS_ORDER.map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${STATUS_META[k].chipDot}`} aria-hidden="true" />
                <span>{STATUS_META[k].label}</span>
                <strong className="text-slate-900 dark:text-slate-100 font-semibold">{counts[k]}</strong>
              </span>
            ))}
          </div>
        </div>

        {autoNotes.length > 0 && (
          <p className="text-sm text-blue-800 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 rounded-lg px-3.5 py-2 m-0">
            {autoNotes.join(' · ')}
          </p>
        )}
      </div>

      {/* Main toolbar + table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-none sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อ หรือตำแหน่ง…"
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px] focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
                  statusFilter === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                ทั้งหมด
              </button>
              {STATUS_ORDER.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setStatusFilter(k)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
                    statusFilter === k
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {STATUS_META[k].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <Copy className="w-4 h-4" />
              <span>คัดลอกรายงาน</span>
            </button>
            <button
              type="button"
              onClick={onOpenExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <ImageDown className="w-4 h-4" />
              <span>ส่งออกภาพ JPG</span>
            </button>
            <button
              type="button"
              onClick={handleAddPerson}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-display font-semibold transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มพนักงาน</span>
            </button>
          </div>
        </div>

        {/* Column headers (desktop) */}
        <div
          aria-hidden="true"
          className="hidden md:grid grid-cols-[2.25rem_3.25rem_minmax(0,1.4fr)_minmax(0,1fr)_17rem_2.5rem] gap-x-3 px-3 pt-2 pb-1 text-xs font-semibold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800"
        >
          <span>ที่</span>
          <span />
          <span>ชื่อ-สกุล</span>
          <span>ตำแหน่ง</span>
          <span>สถานภาพ</span>
          <span />
        </div>

        {filteredRows.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-slate-500 dark:text-slate-400 text-sm m-0">
              {rows.length === 0
                ? 'ยังไม่มีรายชื่อพนักงาน กด “เพิ่มพนักงาน” เพื่อเริ่มต้น'
                : 'ไม่พบรายชื่อที่ตรงกับเงื่อนไขการค้นหา'}
            </p>
            {rows.length === 0 && (
              <button
                type="button"
                onClick={handleAddPerson}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-display font-semibold cursor-pointer min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>เพิ่มพนักงานคนแรก</span>
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 list-none m-0 p-0">
            {filteredRows.map((r) => {
              const originalIndex = rows.findIndex((x) => x.id === r.id);
              const lv = leaveOn(r.id, date);
              const status: StatusKey = lv ? lv.type : 'work';
              const meta = STATUS_META[status];
              const isOff = status === 'official';
              const totalDays = lv ? diffDays(lv.from, lv.to) : 1;
              const currentDay = lv ? diffDays(lv.from, date) : 1;

              return (
                <li key={r.id} className="py-3 px-1 sm:px-3">
                  <div className="grid grid-cols-[3rem_minmax(0,1fr)_2.5rem] md:grid-cols-[2.25rem_3.25rem_minmax(0,1.4fr)_minmax(0,1fr)_17rem_2.5rem] gap-x-3 gap-y-2 items-center">
                    <span className="hidden md:block text-sm font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                      {originalIndex + 1}.
                    </span>

                    {/* Avatar uploader */}
                    <div className="relative w-11 h-11 row-span-2 md:row-span-1 self-start md:self-center">
                      <button
                        type="button"
                        onClick={() => fileInputs.current[r.id]?.click()}
                        title={r.photo ? 'คลิกเพื่อเปลี่ยนรูปภาพ' : 'คลิกเพื่อใส่รูปภาพ (.jpg)'}
                        aria-label={r.photo ? `เปลี่ยนรูป ${r.name}` : `เพิ่มรูป ${r.name}`}
                        className="w-11 h-11 rounded-full overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-blue-700 dark:text-blue-400 font-display font-semibold flex items-center justify-center hover:border-blue-600 transition-colors cursor-pointer p-0"
                      >
                        {uploadingId === r.id ? (
                          <span className="text-[10px]">…</span>
                        ) : (() => {
                          const photoSrc = normalizePhotoSrc(r.photo);
                          if (photoSrc && !brokenPhotos[r.id]) {
                            return (
                              <img
                                src={photoSrc}
                                alt={r.name || 'รูปพนักงาน'}
                                referrerPolicy="no-referrer"
                                onError={() => setBrokenPhotos((prev) => ({ ...prev, [r.id]: true }))}
                                className="w-full h-full object-cover object-top block"
                              />
                            );
                          }
                          return <InfographicAvatarFallback name={r.name} />;
                        })()}
                      </button>
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-1 -bottom-1 w-5 h-5 rounded-full bg-blue-700 text-white border-2 border-white dark:border-slate-900 flex items-center justify-center"
                      >
                        <Camera className="w-2.5 h-2.5" />
                      </span>
                      {r.photo && (
                        <button
                          type="button"
                          onClick={() => onDeletePhoto(r.id, r.photoId || '')}
                          title="ลบรูปภาพ"
                          aria-label={`ลบรูป ${r.name}`}
                          className="absolute -left-1.5 -top-1.5 w-5 h-5 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-red-600 dark:text-red-400 flex items-center justify-center hover:bg-red-50 dark:hover:bg-red-950 cursor-pointer p-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                      <input
                        ref={(el) => {
                          fileInputs.current[r.id] = el;
                        }}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          handlePhotoSelected(r, file);
                        }}
                      />
                    </div>

                    {/* Name */}
                    <input
                      ref={(el) => {
                        nameInputs.current[r.id] = el;
                      }}
                      type="text"
                      value={r.name}
                      aria-label="ชื่อ-สกุล"
                      placeholder="ชื่อ-สกุล"
                      onChange={(e) => onUpdateRow(r.id, { name: e.target.value })}
                      className="w-full min-w-0 px-2.5 py-2 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 focus:bg-slate-50 dark:focus:bg-slate-950 bg-transparent text-sm sm:text-base font-medium focus:outline-none min-h-[40px]"
                    />

                    {/* Position */}
                    <input
                      type="text"
                      value={r.pos}
                      aria-label="ตำแหน่ง"
                      placeholder="ตำแหน่ง"
                      onChange={(e) => onUpdateRow(r.id, { pos: e.target.value })}
                      className="col-start-2 col-span-2 md:col-span-1 md:col-start-auto w-full min-w-0 px-2.5 py-2 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-blue-600 focus:bg-slate-50 dark:focus:bg-slate-950 bg-transparent text-sm text-slate-700 dark:text-slate-300 focus:outline-none min-h-[40px]"
                    />

                    {/* Status selector */}
                    <div className="col-span-3 md:col-span-1 flex items-center gap-2 min-w-0">
                      <label
                        className={`flex-1 flex items-center gap-2 px-3 rounded-lg min-h-[42px] font-display font-semibold text-sm ${meta.badgeBg} ${meta.badgeText} transition-colors`}
                      >
                        <StatusIcon status={status} color={meta.igColor} size={18} />
                        <select
                          value={status}
                          aria-label={`สถานภาพของ ${r.name || 'พนักงาน'}`}
                          onChange={(e) => onSetStatus(r.id, e.target.value as StatusKey)}
                          className="flex-1 min-w-0 bg-transparent border-0 text-white font-display font-semibold text-sm cursor-pointer focus:outline-none"
                        >
                          {STATUS_ORDER.map((k) => (
                            <option key={k} value={k} className="text-slate-900 bg-white font-sans">
                              {STATUS_META[k].label}
                            </option>
                          ))}
                        </select>
                        {status === 'work' && (
                          <span className="text-xs font-normal opacity-90 whitespace-nowrap hidden sm:inline">
                            {STATUS_META.work.sub}
                          </span>
                        )}
                      </label>
                      {lv && (
                        <span className="text-sm text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {totalDays} วัน
                        </span>
                      )}
                    </div>

                    {/* Delete row */}
                    <button
                      type="button"
                      onClick={() => onRemoveRow(r.id)}
                      aria-label={`ลบ ${r.name || 'แถวนี้'}`}
                      className="row-start-1 col-start-3 md:row-start-auto md:col-start-auto w-10 h-10 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Inline leave details */}
                  {lv && (
                    <div className="mt-3 md:ml-[6.25rem] md:mr-12 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 flex flex-wrap gap-3 items-end">
                      <label className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
                        <span>{isOff ? 'ไปราชการตั้งแต่วันที่' : 'ลาตั้งแต่วันที่'}</span>
                        <input
                          type="date"
                          value={lv.from}
                          onChange={(e) => {
                            if (e.target.value) onUpdateLeaveRange(lv.id, r.id, e.target.value, lv.to);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm min-h-[38px] tabular-nums"
                        />
                      </label>

                      <label className="flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
                        <span>{isOff ? 'ถึงวันที่' : 'ลาวันสุดท้าย'}</span>
                        <input
                          type="date"
                          min={lv.from}
                          value={lv.to}
                          onChange={(e) => {
                            if (e.target.value) onUpdateLeaveRange(lv.id, r.id, lv.from, e.target.value);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm min-h-[38px] tabular-nums"
                        />
                      </label>

                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200 pb-2 tabular-nums">
                        รวม {totalDays} วัน · วันที่ {currentDay} ของการ{isOff ? 'ไปราชการ' : 'ลา'}
                      </span>

                      <label className="w-full flex flex-col gap-1 text-xs text-slate-600 dark:text-slate-400">
                        <span>{isOff ? 'รายละเอียดราชการ (เรื่อง สถานที่ ผู้ติดต่อ ฯลฯ)' : 'หมายเหตุ'}</span>
                        <textarea
                          rows={2}
                          value={lv.note}
                          placeholder="เช่น ประชุมที่หน่วยงาน... โทรติดต่อ..."
                          onChange={(e) => onUpdateLeaveNote(lv.id, e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm resize-y"
                        />
                      </label>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-200 dark:border-slate-800 m-0">
          {isLive
            ? 'ข้อมูลและรูปภาพเชื่อมต่อและบันทึกอัตโนมัติใน Google Sheets และ Google Drive · สถานภาพการลาดึงจากหน้า “บันทึกการลา” อัตโนมัติ'
            : 'กำลังทำงานในโหมดทดลองใช้ (ข้อมูลเก็บไว้ในเบราว์เซอร์นี้) · ไปที่แท็บ “คู่มือ & ตั้งค่า” เพื่อเชื่อม Google Sheets และ Google Drive ของจริง'}
        </p>

        {copyFallback && (
          <textarea
            readOnly
            value={copyFallback}
            aria-label="ข้อความรายงานสำหรับคัดลอก"
            onFocus={(e) => e.currentTarget.select()}
            className="w-full min-h-36 p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-sans resize-y"
          />
        )}
      </section>
    </div>
  );
}
