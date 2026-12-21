import { useMemo, useState, type FormEvent } from 'react';
import { FileSpreadsheet, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import {
  LEAVE_TYPES,
  STATUS_META,
  type LeaveRecord,
  type LeaveStatRow,
  type LeaveType,
  type StaffRow,
} from '../types';
import { addDays, diffDays, fiscalYearOfDate, fiscalYearOfYmd, fiscalYearRange, shortDate, todayYmd } from '../utils/dateUtils';
import { exportLeaveStatsToExcel } from '../utils/excelExport';
import { LeaveStatsJpegModal } from './LeaveStatsJpegModal';

interface LeaveViewProps {
  title: string;
  rows: StaffRow[];
  leaves: LeaveRecord[];
  isLive?: boolean;
  onSaveToDrive?: (dataUrl: string, filename: string) => Promise<{ url?: string }>;
  onAddLeave: (pid: string, type: LeaveType, from: string, to: string, note: string) => boolean;
  onRemoveLeave: (id: string) => void;
  onToast: (msg: string) => void;
}

export function LeaveView({
  title,
  rows,
  leaves,
  isLive = false,
  onSaveToDrive,
  onAddLeave,
  onRemoveLeave,
  onToast,
}: LeaveViewProps) {
  const currentFiscalYear = fiscalYearOfDate(new Date());
  const [lvYear, setLvYear] = useState(currentFiscalYear);
  const [personId, setPersonId] = useState(rows[0]?.id || '');
  const [type, setType] = useState<LeaveType>('sick');
  const [from, setFrom] = useState(todayYmd());
  const [to, setTo] = useState(todayYmd());
  const [note, setNote] = useState('');
  const [exporting, setExporting] = useState(false);
  const [jpegOpen, setJpegOpen] = useState(false);

  const activePersonId = rows.some((r) => r.id === personId) ? personId : rows[0]?.id || '';

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentFiscalYear, lvYear]);
    leaves.forEach((l) => {
      set.add(fiscalYearOfYmd(l.from));
      set.add(fiscalYearOfYmd(l.to));
    });
    return Array.from(set).sort((a, b) => b - a);
  }, [leaves, currentFiscalYear, lvYear]);

  const fyRange = useMemo(() => fiscalYearRange(lvYear), [lvYear]);

  const { statRows, totals, inYearLeaves } = useMemo(() => {
    const y0 = fyRange.start;
    const y1 = fyRange.end;
    const map = new Map<string, LeaveStatRow>();

    const personInfo = (pid: string, l?: LeaveRecord) => {
      const found = rows.find((r) => r.id === pid);
      return found
        ? { n: found.name, p: found.pos, gone: false }
        : { n: l?.pname || '-', p: l?.ppos || '', gone: true };
    };

    const ensureSlot = (pid: string, l?: LeaveRecord): LeaveStatRow => {
      const existing = map.get(pid);
      if (existing) return existing;
      const info = personInfo(pid, l);
      const slot: LeaveStatRow = {
        pid,
        n: info.n,
        p: info.p,
        gone: info.gone,
        sick: 0,
        personal: 0,
        official: 0,
        times: 0,
      };
      map.set(pid, slot);
      return slot;
    };

    rows.forEach((r) => ensureSlot(r.id));

    const filtered = leaves.filter((l) => l.to >= y0 && l.from <= y1);
    filtered.forEach((l) => {
      const slot = ensureSlot(l.pid, l);
      const start = l.from < y0 ? y0 : l.from;
      const end = l.to > y1 ? y1 : l.to;
      slot[l.type] += diffDays(start, end);
      slot.times += 1;
    });

    const list = Array.from(map.values());
    const tot = { sick: 0, personal: 0, official: 0, times: 0 };
    list.forEach((s) => {
      tot.sick += s.sick;
      tot.personal += s.personal;
      tot.official += s.official;
      tot.times += s.times;
    });

    return {
      statRows: list,
      totals: tot,
      inYearLeaves: filtered.slice().sort((a, b) => (a.from < b.from ? 1 : -1)),
    };
  }, [rows, leaves, fyRange]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activePersonId) {
      onToast('ยังไม่มีรายชื่อ กรุณาเพิ่มพนักงานในหน้ารายงานสถานภาพก่อน');
      return;
    }
    if (!from || !to || to < from) {
      onToast('เลือกวันที่ให้ถูกต้อง (วันสุดท้ายต้องไม่ก่อนวันเริ่ม)');
      return;
    }
    const ok = onAddLeave(activePersonId, type, from, to, note.trim());
    if (ok) {
      setNote('');
      setLvYear(fiscalYearOfYmd(from));
    }
  }

  async function handleExportExcel() {
    if (exporting || !statRows.length) {
      if (!statRows.length) onToast('ยังไม่มีรายชื่อให้ส่งออก');
      return;
    }
    setExporting(true);
    try {
      await exportLeaveStatsToExcel(title, lvYear, statRows, inYearLeaves);
      onToast('ส่งออกไฟล์ Excel เรียบร้อยแล้ว');
    } catch {
      onToast('สร้างไฟล์ Excel ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setExporting(false);
    }
  }

  const today = todayYmd();
  const formDays = from && to && to >= from ? diffDays(from, to) : 0;

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <h1 className="font-display font-bold text-2xl tracking-tight m-0">บันทึกการลา</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 mb-0">
          ใช้รายชื่อชุดเดียวกับหน้ารายงานสถานภาพ สามารถบันทึกวันลาล่วงหน้าได้ ระบบจะแสดงเป็นปฏิบัติงานจนถึงวันลา เปลี่ยนสถานะอัตโนมัติเมื่อถึงวัน และกลับเป็นปฏิบัติงานหลังวันสุดท้าย
        </p>
      </div>

      {/* Add leave form */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <h2 className="font-display font-semibold text-lg m-0 mb-4">เพิ่มรายการลา / ไปราชการ</h2>
        <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-slate-700 dark:text-slate-300 font-medium">ชื่อพนักงาน</span>
            <select
              value={activePersonId}
              onChange={(e) => setPersonId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            >
              {rows.length === 0 ? (
                <option value="">ยังไม่มีรายชื่อ</option>
              ) : (
                rows.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name || '(ยังไม่ใส่ชื่อ)'}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-slate-700 dark:text-slate-300 font-medium">ประเภท</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as LeaveType)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px]"
            >
              {LEAVE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {STATUS_META[t].label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-slate-700 dark:text-slate-300 font-medium">ตั้งแต่วันที่</span>
            <input
              type="date"
              required
              value={from}
              onChange={(e) => {
                const next = e.target.value;
                setFrom(next);
                if (to < next) setTo(next);
              }}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px] tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm">
            <span className="text-slate-700 dark:text-slate-300 font-medium">
              วันสุดท้าย {formDays > 0 && <span className="text-blue-700 dark:text-blue-400 font-normal">(รวม {formDays} วัน)</span>}
            </span>
            <input
              type="date"
              required
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[40px] tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-sm sm:col-span-2 lg:col-span-3">
            <span className="text-slate-700 dark:text-slate-300 font-medium">หมายเหตุ (ไม่บังคับ)</span>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="รายละเอียดเพิ่มเติม เช่น อาการป่วย สถานที่ไปราชการ เบอร์ติดต่อ"
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm resize-y"
            />
          </label>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-display font-semibold text-sm transition-colors cursor-pointer min-h-[44px]"
          >
            <Plus className="w-4 h-4" />
            <span>บันทึกการลา</span>
          </button>
        </form>
      </section>

      {/* Statistics table */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-display font-semibold text-lg m-0">สถิติการลา</h2>
            <select
              aria-label="เลือกปีงบประมาณ"
              value={lvYear}
              onChange={(e) => setLvYear(Number(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm min-h-[38px] tabular-nums"
            >
              {availableYears.map((y) => {
                const range = fiscalYearRange(y);
                return (
                  <option key={y} value={y}>
                    ปีงบประมาณ {range.beYear} ({range.label})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-sm font-medium transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>{exporting ? 'กำลังสร้างไฟล์…' : 'ส่งออกข้อมูล (Excel)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!statRows.length) {
                  onToast('ยังไม่มีรายชื่อให้ส่งออก');
                  return;
                }
                setJpegOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition-colors cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <ImageIcon className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              <span>ส่งออกภาพ (JPEG)</span>
            </button>
          </div>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 m-0 -mt-2 tabular-nums">
          ช่วงเวลาปีงบประมาณ พ.ศ. {fyRange.beYear}: {shortDate(fyRange.start)} ถึง {shortDate(fyRange.end)}
        </p>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-[32rem] text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-2 text-center font-semibold w-12">ที่</th>
                <th className="py-2.5 px-2 text-left font-semibold">ชื่อ-สกุล</th>
                <th className="py-2.5 px-2 text-right font-semibold">ลาป่วย</th>
                <th className="py-2.5 px-2 text-right font-semibold">ลากิจ</th>
                <th className="py-2.5 px-2 text-right font-semibold">ราชการ</th>
                <th className="py-2.5 px-2 text-right font-semibold">รวม (วัน)</th>
                <th className="py-2.5 px-2 text-right font-semibold">ครั้ง</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 tabular-nums">
              {statRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500 dark:text-slate-400">
                    ยังไม่มีรายชื่อ
                  </td>
                </tr>
              ) : (
                statRows.map((s, idx) => (
                  <tr key={s.pid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-2 text-center text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-2 text-left">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {s.n || '-'}
                        {s.gone && (
                          <span className="text-xs text-slate-500 font-normal ml-1.5">(ไม่อยู่ในรายชื่อแล้ว)</span>
                        )}
                      </div>
                      {s.p && <div className="text-xs text-slate-500 dark:text-slate-400">{s.p}</div>}
                    </td>
                    <td className="py-2.5 px-2 text-right">{s.sick}</td>
                    <td className="py-2.5 px-2 text-right">{s.personal}</td>
                    <td className="py-2.5 px-2 text-right">{s.official}</td>
                    <td className="py-2.5 px-2 text-right font-semibold">{s.sick + s.personal + s.official}</td>
                    <td className="py-2.5 px-2 text-right">{s.times}</td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-200 dark:border-slate-700 font-semibold tabular-nums">
                <td className="py-3 px-2" />
                <td className="py-3 px-2 text-left">รวมทั้งหมด</td>
                <td className="py-3 px-2 text-right">{totals.sick}</td>
                <td className="py-3 px-2 text-right">{totals.personal}</td>
                <td className="py-3 px-2 text-right">{totals.official}</td>
                <td className="py-3 px-2 text-right">{totals.sick + totals.personal + totals.official}</td>
                <td className="py-3 px-2 text-right">{totals.times}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Yearly leave list */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display font-semibold text-lg m-0">
          รายการลาทั้งหมดของปีงบประมาณ พ.ศ. {fyRange.beYear}{' '}
          <span className="text-sm font-normal text-slate-500 dark:text-slate-400 tabular-nums">
            ({fyRange.label})
          </span>
        </h2>
        {inYearLeaves.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center m-0">
            ยังไม่มีบันทึกการลาในปีงบประมาณนี้
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 list-none m-0 p-0">
            {inYearLeaves.map((l) => {
              const found = rows.find((r) => r.id === l.pid);
              const name = found ? found.name : l.pname || '-';
              const meta = STATUS_META[l.type];
              const days = diffDays(l.from, l.to);
              let statusDesc = '';
              let statusClass = 'text-slate-500 dark:text-slate-400';
              if (today < l.from) {
                statusDesc = `ล่วงหน้า · แสดงเป็นปฏิบัติงานจนถึง ${shortDate(addDays(l.from, -1))} แล้วเปลี่ยนเป็น${meta.label}อัตโนมัติ`;
                statusClass = 'text-blue-700 dark:text-blue-400';
              } else if (today <= l.to) {
                statusDesc = `กำลัง${meta.label} · กลับปฏิบัติงาน ${shortDate(addDays(l.to, 1))}`;
                statusClass = 'text-amber-700 dark:text-amber-400 font-medium';
              } else {
                statusDesc = 'ครบกำหนดแล้ว · กลับเป็นปฏิบัติงานแล้ว เก็บไว้ในสถิติ';
              }

              return (
                <li key={l.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-sm">
                      <span className={`font-display font-semibold ${l.type === 'sick' ? 'text-red-700 dark:text-red-400' : l.type === 'personal' ? 'text-amber-700 dark:text-amber-400' : 'text-blue-700 dark:text-blue-400'}`}>
                        {meta.label}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <strong className="text-slate-900 dark:text-slate-100">{name || '-'}</strong>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="text-slate-600 dark:text-slate-300 tabular-nums">
                        {shortDate(l.from)}
                        {l.to !== l.from ? ` – ${shortDate(l.to)}` : ''} ({days} วัน)
                      </span>
                    </div>
                    <p className={`text-xs m-0 ${statusClass}`}>{statusDesc}</p>
                    {l.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 m-0 whitespace-pre-wrap break-words">
                        {l.note}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveLeave(l.id)}
                    aria-label="ลบรายการลา"
                    className="w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <LeaveStatsJpegModal
        open={jpegOpen}
        title={title}
        fiscalYear={lvYear}
        statRows={statRows}
        leaves={inYearLeaves}
        isLive={isLive}
        onSaveToDrive={onSaveToDrive}
        onClose={() => setJpegOpen(false)}
        onToast={onToast}
      />
    </div>
  );
}
