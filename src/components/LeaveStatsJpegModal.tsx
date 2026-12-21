import { useEffect, useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Download, ExternalLink, X } from 'lucide-react';
import { STATUS_META, type LeaveRecord, type LeaveStatRow, type LeaveType } from '../types';
import { diffDays, fiscalYearRange, isValidHttpsUrl, shortDate, todayYmd } from '../utils/dateUtils';

export type StatsExportFilter = 'all' | LeaveType;

interface LeaveStatsJpegModalProps {
  open: boolean;
  title: string;
  fiscalYear: number;
  statRows: LeaveStatRow[];
  leaves: LeaveRecord[];
  isLive: boolean;
  onSaveToDrive?: (dataUrl: string, filename: string) => Promise<{ url?: string }>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const FONT_THAI = '"Sarabun", "Noto Sans Thai", system-ui, sans-serif';

const FILTER_META: Record<
  StatsExportFilter,
  { tabLabel: string; fileSlug: string; headerBg: string; detailBg: string; activeClass: string }
> = {
  all: {
    tabLabel: 'รวมทุกประเภท',
    fileSlug: 'all',
    headerBg: '#d9ebf9',
    detailBg: '#e8f3fd',
    activeClass: 'bg-blue-700 text-white border-blue-700',
  },
  sick: {
    tabLabel: 'ลาป่วย',
    fileSlug: 'sick',
    headerBg: '#fce4e3',
    detailBg: '#fff2f1',
    activeClass: 'bg-red-700 text-white border-red-700',
  },
  personal: {
    tabLabel: 'ลากิจ',
    fileSlug: 'personal',
    headerBg: '#fef0d6',
    detailBg: '#fff8eb',
    activeClass: 'bg-amber-600 text-white border-amber-600',
  },
  official: {
    tabLabel: 'ราชการ',
    fileSlug: 'official',
    headerBg: '#dbeafe',
    detailBg: '#eff6ff',
    activeClass: 'bg-blue-600 text-white border-blue-600',
  },
};

function groupLeavesByPerson(
  leaves: LeaveRecord[],
  fyStart: string,
  fyEnd: string,
  filter: StatsExportFilter,
): Map<string, LeaveRecord[]> {
  const map = new Map<string, LeaveRecord[]>();
  leaves.forEach((l) => {
    if (filter !== 'all' && l.type !== filter) return;
    if (l.to < fyStart || l.from > fyEnd) return;
    const arr = map.get(l.pid) || [];
    arr.push(l);
    map.set(l.pid, arr);
  });
  map.forEach((arr) => {
    arr.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to.localeCompare(b.to)));
  });
  return map;
}

function formatLeaveText(
  lv: LeaveRecord,
  fyStart: string,
  fyEnd: string,
  includeType: boolean,
): string {
  const clampedStart = lv.from < fyStart ? fyStart : lv.from;
  const clampedEnd = lv.to > fyEnd ? fyEnd : lv.to;
  const daysInFy = diffDays(clampedStart, clampedEnd);
  const isCrossFy = lv.from < fyStart || lv.to > fyEnd;
  const dateRange =
    lv.from === lv.to ? shortDate(lv.from) : `${shortDate(lv.from)} – ${shortDate(lv.to)}`;
  const dayText = isCrossFy ? `นับในปีงบฯ นี้ ${daysInFy} วัน` : `${daysInFy} วัน`;
  const prefix = includeType ? `${STATUS_META[lv.type].label}: ` : '';
  const note = (lv.note || '').replace(/\s+/g, ' ').trim();
  return note
    ? `${prefix}${dateRange} (${dayText}) หมายเหตุ: ${note}`
    : `${prefix}${dateRange} (${dayText})`;
}

/**
 * Use explicit hex colors and inline table styles so html2canvas renders a crisp
 * white printable report matching the Excel layout without Tailwind v4 oklch() errors.
 */
function LeaveStatsSheet({
  title,
  fiscalYear,
  filter,
  statRows,
  leaves,
}: {
  title: string;
  fiscalYear: number;
  filter: StatsExportFilter;
  statRows: LeaveStatRow[];
  leaves: LeaveRecord[];
}) {
  const { beYear, start: fyStart, end: fyEnd } = fiscalYearRange(fiscalYear);
  const meta = FILTER_META[filter];
  const leavesByPid = useMemo(
    () => groupLeavesByPerson(leaves, fyStart, fyEnd, filter),
    [leaves, fyStart, fyEnd, filter],
  );
  const maxLeaveCols = Math.max(1, ...statRows.map((s) => (leavesByPid.get(s.pid) || []).length));
  const isAll = filter === 'all';
  const headingLabel = isAll ? 'สถิติการลา' : `สถิติ${STATUS_META[filter].label}`;
  const fullHeading = title ? `${headingLabel} - ${title}` : headingLabel;
  const subtitle = `ประจำปีงบประมาณ พ.ศ. ${beYear} (${shortDate(fyStart)} ถึง ${shortDate(fyEnd)}) (ข้อมูล ณ วันที่ ${shortDate(todayYmd())})`;

  const totals = useMemo(() => {
    const t = { sick: 0, personal: 0, official: 0, days: 0, times: 0 };
    statRows.forEach((s) => {
      const personLeaves = leavesByPid.get(s.pid) || [];
      t.sick += s.sick;
      t.personal += s.personal;
      t.official += s.official;
      t.days += isAll ? s.sick + s.personal + s.official : s[filter];
      t.times += personLeaves.length;
    });
    return t;
  }, [statRows, leavesByPid, isAll, filter]);

  const cellBase: React.CSSProperties = {
    boxSizing: 'border-box',
    border: '1px solid #9aa5b1',
    padding: '7px 14px',
    whiteSpace: 'nowrap',
    verticalAlign: 'middle',
    fontFamily: FONT_THAI,
    fontSize: '18px',
    lineHeight: 1.45,
    color: '#111827',
  };

  return (
    <div
      style={{
        boxSizing: 'border-box',
        background: '#ffffff',
        color: '#111827',
        fontFamily: FONT_THAI,
        padding: '36px 40px 40px',
        minWidth: '1280px',
        width: 'max-content',
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: '22px' }}>
        <h2
          style={{
            margin: 0,
            fontFamily: FONT_THAI,
            fontSize: '24px',
            fontWeight: 700,
            lineHeight: 1.35,
            color: '#111827',
            whiteSpace: 'nowrap',
          }}
        >
          {fullHeading}
        </h2>
        <p
          style={{
            margin: '6px 0 0',
            fontFamily: FONT_THAI,
            fontSize: '18px',
            fontWeight: 400,
            lineHeight: 1.4,
            color: '#1f2937',
            whiteSpace: 'nowrap',
          }}
        >
          {subtitle}
        </p>
      </div>

      <table
        style={{
          borderCollapse: 'collapse',
          width: '100%',
          background: '#ffffff',
          fontFamily: FONT_THAI,
        }}
      >
        <thead>
          <tr>
            <th
              style={{
                ...cellBase,
                fontWeight: 700,
                textAlign: 'center',
                background: meta.headerBg,
              }}
            >
              ลำดับ
            </th>
            <th
              style={{
                ...cellBase,
                fontWeight: 700,
                textAlign: 'center',
                background: meta.headerBg,
              }}
            >
              ชื่อ-สกุล
            </th>
            <th
              style={{
                ...cellBase,
                fontWeight: 700,
                textAlign: 'center',
                background: meta.headerBg,
              }}
            >
              ตำแหน่ง
            </th>
            {isAll ? (
              <>
                <th
                  style={{
                    ...cellBase,
                    fontWeight: 700,
                    textAlign: 'center',
                    background: meta.headerBg,
                  }}
                >
                  ลาป่วย (วัน)
                </th>
                <th
                  style={{
                    ...cellBase,
                    fontWeight: 700,
                    textAlign: 'center',
                    background: meta.headerBg,
                  }}
                >
                  ลากิจ (วัน)
                </th>
                <th
                  style={{
                    ...cellBase,
                    fontWeight: 700,
                    textAlign: 'center',
                    background: meta.headerBg,
                  }}
                >
                  ราชการ (วัน)
                </th>
                <th
                  style={{
                    ...cellBase,
                    fontWeight: 700,
                    textAlign: 'center',
                    background: meta.headerBg,
                  }}
                >
                  รวม (วัน)
                </th>
              </>
            ) : (
              <th
                style={{
                  ...cellBase,
                  fontWeight: 700,
                  textAlign: 'center',
                  background: meta.headerBg,
                }}
              >
                รวม{STATUS_META[filter].label} (วัน)
              </th>
            )}
            <th
              style={{
                ...cellBase,
                fontWeight: 700,
                textAlign: 'center',
                background: meta.headerBg,
              }}
            >
              ครั้ง
            </th>
            {Array.from({ length: maxLeaveCols }, (_, i) => (
              <th
                key={i}
                style={{
                  ...cellBase,
                  fontWeight: 700,
                  textAlign: 'center',
                  background: meta.detailBg,
                  minWidth: '280px',
                }}
              >
                ครั้งที่ {i + 1}(เริ่ม – สิ้นสุด)
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {statRows.length === 0 ? (
            <tr>
              <td
                colSpan={(isAll ? 8 : 5) + maxLeaveCols}
                style={{ ...cellBase, textAlign: 'center', color: '#64748b', padding: '24px' }}
              >
                ยังไม่มีรายชื่อ
              </td>
            </tr>
          ) : (
            statRows.map((s, idx) => {
              const personLeaves = leavesByPid.get(s.pid) || [];
              const sumAll = s.sick + s.personal + s.official;
              return (
                <tr key={s.pid}>
                  <td style={{ ...cellBase, textAlign: 'center' }}>{idx + 1}</td>
                  <td style={{ ...cellBase, textAlign: 'left' }}>
                    {s.n || '-'}
                    {s.gone ? ' (ไม่อยู่ในรายชื่อแล้ว)' : ''}
                  </td>
                  <td style={{ ...cellBase, textAlign: 'left' }}>{s.p || ''}</td>
                  {isAll ? (
                    <>
                      <td style={{ ...cellBase, textAlign: 'center' }}>{s.sick}</td>
                      <td style={{ ...cellBase, textAlign: 'center' }}>{s.personal}</td>
                      <td style={{ ...cellBase, textAlign: 'center' }}>{s.official}</td>
                      <td style={{ ...cellBase, textAlign: 'center', fontWeight: 700 }}>{sumAll}</td>
                    </>
                  ) : (
                    <td style={{ ...cellBase, textAlign: 'center', fontWeight: 700 }}>
                      {s[filter]}
                    </td>
                  )}
                  <td style={{ ...cellBase, textAlign: 'center' }}>{personLeaves.length}</td>
                  {Array.from({ length: maxLeaveCols }, (_, k) => {
                    const lv = personLeaves[k];
                    return (
                      <td key={k} style={{ ...cellBase, textAlign: 'left', minWidth: '280px' }}>
                        {lv ? formatLeaveText(lv, fyStart, fyEnd, isAll) : ''}
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
        <tfoot>
          <tr>
            <td style={{ ...cellBase, fontWeight: 700, background: '#f1f3f5' }} />
            <td style={{ ...cellBase, fontWeight: 700, textAlign: 'left', background: '#f1f3f5' }}>
              รวมทั้งหมด
            </td>
            <td style={{ ...cellBase, fontWeight: 700, background: '#f1f3f5' }} />
            {isAll ? (
              <>
                <td style={{ ...cellBase, fontWeight: 700, textAlign: 'center', background: '#f1f3f5' }}>
                  {totals.sick}
                </td>
                <td style={{ ...cellBase, fontWeight: 700, textAlign: 'center', background: '#f1f3f5' }}>
                  {totals.personal}
                </td>
                <td style={{ ...cellBase, fontWeight: 700, textAlign: 'center', background: '#f1f3f5' }}>
                  {totals.official}
                </td>
                <td style={{ ...cellBase, fontWeight: 700, textAlign: 'center', background: '#f1f3f5' }}>
                  {totals.days}
                </td>
              </>
            ) : (
              <td style={{ ...cellBase, fontWeight: 700, textAlign: 'center', background: '#f1f3f5' }}>
                {totals.days}
              </td>
            )}
            <td style={{ ...cellBase, fontWeight: 700, textAlign: 'center', background: '#f1f3f5' }}>
              {totals.times}
            </td>
            {Array.from({ length: maxLeaveCols }, (_, k) => (
              <td key={k} style={{ ...cellBase, background: '#f1f3f5' }} />
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

export function LeaveStatsJpegModal({
  open,
  title,
  fiscalYear,
  statRows,
  leaves,
  isLive,
  onSaveToDrive,
  onClose,
  onToast,
}: LeaveStatsJpegModalProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [filter, setFilter] = useState<StatsExportFilter>('all');
  const [saving, setSaving] = useState(false);
  const [resultDataUrl, setResultDataUrl] = useState('');
  const [resultBlobUrl, setResultBlobUrl] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [savingDrive, setSavingDrive] = useState(false);

  useEffect(() => {
    if (!open) {
      setResultDataUrl('');
      setDriveUrl('');
      setSavingDrive(false);
      if (resultBlobUrl) {
        URL.revokeObjectURL(resultBlobUrl);
        setResultBlobUrl('');
      }
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (resultDataUrl) setResultDataUrl('');
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, resultDataUrl, onClose]);

  if (!open) return null;

  const { beYear } = fiscalYearRange(fiscalYear);
  const filename = `leave-statistics-fy${beYear}-${FILTER_META[filter].fileSlug}.jpg`;

  async function waitFonts() {
    const ps: Promise<unknown>[] = [];
    try {
      if (document.fonts && document.fonts.load) {
        const sample = 'สถิติการลา ประจำปีงบประมาณ พ.ศ. 2570 ลำดับ ชื่อ-สกุล ตำแหน่ง รวมทั้งหมด 0123456789';
        ps.push(
          document.fonts.load('400 18px Sarabun', sample),
          document.fonts.load('500 18px Sarabun', sample),
          document.fonts.load('600 18px Sarabun', sample),
          document.fonts.load('700 24px Sarabun', sample),
        );
      }
      if (document.fonts && document.fonts.ready) {
        ps.push(document.fonts.ready);
      }
    } catch {
      // ignore font loading errors
    }
    await Promise.all(ps.map((p) => Promise.resolve(p).catch(() => undefined)));
    await new Promise((r) => setTimeout(r, 150));
  }

  async function handleExportJpeg() {
    if (saving || !stageRef.current) return;
    setSaving(true);
    try {
      await waitFonts();
      const node = stageRef.current;
      const w = node.scrollWidth || node.offsetWidth || 1400;
      const h = node.scrollHeight || node.offsetHeight || 900;
      const scale = Math.max(1, Math.min(2, Math.sqrt(16000000 / (w * h))));

      const canvas = await html2canvas(node, {
        scale,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        width: w,
        height: h,
        windowWidth: Math.max(w + 80, 1440),
        onclone: (clonedDoc) => {
          clonedDoc.querySelectorAll('style').forEach((styleEl) => {
            if (styleEl.textContent && styleEl.textContent.includes('oklch')) {
              styleEl.textContent = styleEl.textContent.replace(/oklch\([^)]*\)/g, '#111827');
            }
          });
          clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((linkEl) => {
            const href = linkEl.getAttribute('href') || '';
            if (!href.includes('fonts.googleapis.com')) {
              linkEl.remove();
            }
          });

          const resetStyle = clonedDoc.createElement('style');
          resetStyle.textContent = `
            *, *::before, *::after { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; font-family: ${FONT_THAI}; background: #ffffff; }
            table { border-collapse: collapse; }
            img[src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"] { display: inline !important; }
          `;
          clonedDoc.head.appendChild(resetStyle);

          const cloneRoot = clonedDoc.querySelector('[data-stats-stage="true"]') as HTMLElement | null;
          if (cloneRoot) {
            cloneRoot.style.position = 'absolute';
            cloneRoot.style.left = '0';
            cloneRoot.style.top = '0';
          }
        },
      });

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.94);
      });

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = reject;
        fr.readAsDataURL(blob);
      });

      if (resultBlobUrl) URL.revokeObjectURL(resultBlobUrl);
      const blobUrl = URL.createObjectURL(blob);
      setResultBlobUrl(blobUrl);
      setResultDataUrl(dataUrl);
      setDriveUrl('');

      if (isLive && onSaveToDrive) {
        setSavingDrive(true);
        try {
          const res = await onSaveToDrive(dataUrl, filename);
          if (res.url && isValidHttpsUrl(res.url)) {
            setDriveUrl(res.url);
            onToast('เก็บสำเนาภาพสถิติ (JPEG) ใน Google Drive เรียบร้อยแล้ว');
          }
        } catch (err) {
          onToast(
            `บันทึกสำเนาลง Google Drive ไม่สำเร็จ: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
          );
        } finally {
          setSavingDrive(false);
        }
      }
    } catch {
      onToast('สร้างภาพ JPEG ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      {/* Offscreen full-width stage for crisp non-wrapping JPEG capture */}
      <div
        data-stats-stage="true"
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-25000px',
          top: 0,
          pointerEvents: 'none',
        }}
      >
        <div ref={stageRef} style={{ width: 'max-content', background: '#ffffff' }}>
          <LeaveStatsSheet
            title={title}
            fiscalYear={fiscalYear}
            filter={filter}
            statRows={statRows}
            leaves={leaves}
          />
        </div>
      </div>

      {/* Preview dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ตัวอย่างภาพสถิติการลา (JPEG)"
        className="fixed inset-0 z-40 bg-slate-950/85 flex flex-col gap-3 p-4 sm:p-6"
      >
        <div className="w-full max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 text-white">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm mr-1">เลือกแผ่นงาน:</span>
            {(['all', 'sick', 'personal', 'official'] as StatsExportFilter[]).map((key) => {
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap min-h-[34px] ${
                    active
                      ? FILTER_META[key].activeClass
                      : 'bg-white/10 text-white border-white/20 hover:bg-white/20'
                  }`}
                >
                  {FILTER_META[key].tabLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving || statRows.length === 0}
              onClick={handleExportJpeg}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-display font-semibold cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{saving ? 'กำลังสร้างภาพ…' : 'บันทึกเป็น JPEG'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              <span>ปิด</span>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-auto rounded-xl bg-white shadow-2xl max-w-7xl w-full mx-auto">
          <LeaveStatsSheet
            title={title}
            fiscalYear={fiscalYear}
            filter={filter}
            statRows={statRows}
            leaves={leaves}
          />
        </div>
      </div>

      {/* Generated JPEG download dialog */}
      {resultDataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ภาพสถิติการลาที่สร้างแล้ว"
          className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col gap-3 p-4 sm:p-6"
        >
          <p className="text-white text-sm text-center m-0">
            {isLive && onSaveToDrive
              ? savingDrive
                ? 'สร้างภาพเสร็จแล้ว กำลังบันทึกสำเนาลง Google Drive…'
                : 'กด “ดาวน์โหลด JPEG” หรือกดค้างที่รูปเพื่อบันทึก (เก็บสำเนาไว้ใน Google Drive ด้วย)'
              : 'กด “ดาวน์โหลด JPEG” หรือกดค้างที่รูปเพื่อบันทึก'}
          </p>
          <div className="flex-1 min-h-0 overflow-auto flex justify-center items-center">
            <img
              src={resultDataUrl}
              alt="ตารางสถิติการลา"
              className="max-w-full max-h-full h-auto rounded-lg bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <a
              href={resultBlobUrl}
              download={filename}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-display font-semibold min-h-[40px]"
            >
              <Download className="w-4 h-4" />
              <span>ดาวน์โหลด JPEG</span>
            </a>
            {driveUrl && (
              <a
                href={driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium min-h-[40px]"
              >
                <ExternalLink className="w-4 h-4" />
                <span>เปิดใน Google Drive</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setResultDataUrl('')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-medium cursor-pointer min-h-[40px]"
            >
              <span>ปิด</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
