import { useEffect, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Download, ExternalLink, X } from 'lucide-react';
import { STATUS_META, STATUS_ORDER, type LeaveRecord, type StaffRow, type StatusKey } from '../types';
import { diffDays, isValidHttpsUrl, shortDate, thaiDateParts } from '../utils/dateUtils';
import { InfographicAvatarFallback, StatusIcon } from './StatusIcon';

interface InfographicModalProps {
  open: boolean;
  title: string;
  date: string;
  rows: StaffRow[];
  leaves: LeaveRecord[];
  isLive: boolean;
  onSaveToDrive: (dataUrl: string, filename: string) => Promise<{ url?: string }>;
  onClose: () => void;
  onToast: (msg: string) => void;
}

/**
 * Use explicit hex/rgba values inside the infographic sheet so html2canvas 1.4.x
 * never trips over Tailwind v4 oklch() color tokens during JPG rendering.
 */
function InfographicSheet({
  title,
  date,
  rows,
  leaves,
  fixedDesktop = false,
}: {
  title: string;
  date: string;
  rows: StaffRow[];
  leaves: LeaveRecord[];
  fixedDesktop?: boolean;
}) {
  const counts: Record<StatusKey, number> = { work: 0, sick: 0, personal: 0, official: 0 };
  const dateParts = thaiDateParts(date);

  const items = rows.map((r, idx) => {
    const lv = leaves.find((l) => l.pid === r.id && l.from <= date && date <= l.to);
    const status: StatusKey = lv ? lv.type : 'work';
    counts[status] += 1;
    const days = lv ? diffDays(lv.from, lv.to) : 1;
    const sub = status === 'work' ? STATUS_META.work.sub : `/ ${days} วัน`;
    const metaWhen = lv
      ? lv.from === lv.to
        ? `วันที่ ${shortDate(lv.from)}`
        : `ตั้งแต่ ${shortDate(lv.from)} ถึง ${shortDate(lv.to)}`
      : '';
    const verb = status === 'official' ? 'ไปราชการ' : 'ลา';
    const note = lv?.note?.trim() || '';

    return { r, idx, status, lv, days, sub, metaWhen, verb, note };
  });

  return (
    <div
      className="ig-canvas"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        padding: fixedDesktop ? '32px' : '24px',
        borderRadius: fixedDesktop ? '0px' : '18px',
        fontSize: fixedDesktop ? '21px' : '15px',
        color: '#102338',
        background:
          'radial-gradient(circle at 0% 0%, #ffffff 0, rgba(255,255,255,0) 38%), radial-gradient(circle at 100% 100%, #b6daf4 0, rgba(182,218,244,0) 45%), linear-gradient(180deg, #e8f3fd, #cde5f8)',
      }}
    >
      <h2
        style={{
          margin: 0,
          textAlign: 'center',
          fontFamily: '"Prompt", "Noto Sans Thai", system-ui, sans-serif',
          fontWeight: 700,
          fontSize: fixedDesktop ? '42px' : '26px',
          lineHeight: 1.25,
          color: '#0c1a2a',
          textShadow: '0 0 4px #ffffff, 0 0 8px #ffffff, 0 2px 6px rgba(12,26,42,0.22)',
          textWrap: 'balance',
        }}
      >
        {title || 'รายงานสถานภาพการปฏิบัติงานประจำวัน'}
      </h2>

      {dateParts && (
        <div
          style={{
            alignSelf: 'center',
            fontFamily: '"Prompt", "Noto Sans Thai", system-ui, sans-serif',
            fontWeight: 600,
            color: '#ffffff',
            textAlign: 'center',
            borderRadius: '999px',
            padding: fixedDesktop ? '6px 28px' : '6px 20px',
            fontSize: fixedDesktop ? '26px' : '18px',
            background: 'linear-gradient(180deg, #3b8bf0, #1c5ccc)',
            boxShadow: '0 4px 14px rgba(28, 92, 204, 0.35)',
          }}
        >
          วัน{dateParts.dayName}ที่{' '}
          <strong style={{ color: '#ffe45c', fontWeight: 700 }}>{dateParts.dateNum}</strong>{' '}
          {dateParts.month}{' '}
          <strong style={{ color: '#ffe45c', fontWeight: 700 }}>{dateParts.yearBe}</strong>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
          borderRadius: '18px',
          padding: fixedDesktop ? '18px' : '12px',
          background: 'rgba(255,255,255,0.62)',
          border: '1px solid #b7d6ee',
        }}
      >
        <div
          className={fixedDesktop ? 'grid' : 'hidden sm:grid'}
          style={{
            gridTemplateColumns: 'minmax(0,1.9fr) 76px minmax(0,1.1fr) minmax(0,1.7fr)',
            columnGap: '12px',
            padding: '0 16px',
            fontWeight: 600,
            color: '#1b3a57',
            textAlign: 'center',
          }}
        >
          <span style={{ textAlign: 'left' }}>ชื่อ-สกุล</span>
          <span />
          <span>ตำแหน่ง</span>
          <span>สถานภาพ</span>
        </div>

        {items.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#4c6b88', padding: '32px 0' }}>ยังไม่มีรายชื่อ</div>
        ) : (
          items.map(({ r, idx, status, lv, days, sub, metaWhen, verb, note }) => {
            const meta = STATUS_META[status];
            return (
              <div
                key={r.id}
                style={{
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '10px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  boxShadow: '0 2px 10px rgba(20,60,100,0.09)',
                }}
              >
                <div
                  className={
                    fixedDesktop
                      ? 'grid'
                      : 'grid grid-cols-[54px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.9fr)_76px_minmax(0,1.1fr)_minmax(0,1.7fr)]'
                  }
                  style={
                    fixedDesktop
                      ? {
                          gridTemplateColumns: 'minmax(0,1.9fr) 76px minmax(0,1.1fr) minmax(0,1.7fr)',
                          columnGap: '12px',
                          alignItems: 'center',
                        }
                      : { columnGap: '12px', rowGap: '6px', alignItems: 'center' }
                  }
                >
                  <div
                    className={fixedDesktop ? '' : 'col-start-2 sm:col-start-1 sm:row-start-1'}
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: '8px',
                      fontWeight: 500,
                      color: '#102338',
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    <span style={{ color: '#4c6b88', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                      {idx + 1}.
                    </span>
                    <span>{r.name || '-'}</span>
                  </div>

                  <div
                    className={fixedDesktop ? '' : 'col-start-1 row-start-1 row-span-2 sm:col-start-2 sm:row-span-1'}
                    style={{
                      width: fixedDesktop ? '66px' : '50px',
                      height: fixedDesktop ? '66px' : '50px',
                      justifySelf: 'center',
                    }}
                  >
                    {r.photo ? (
                      <img
                        src={r.photo}
                        alt={r.name || 'รูปพนักงาน'}
                        referrerPolicy="no-referrer"
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          borderRadius: '999px',
                          display: 'block',
                          border: '2px solid #ffffff',
                          boxShadow: '0 2px 8px rgba(20,60,100,0.28)',
                        }}
                      />
                    ) : (
                      <InfographicAvatarFallback name={r.name} />
                    )}
                  </div>

                  <div
                    className={fixedDesktop ? '' : 'col-start-2 sm:col-start-3 sm:row-start-1 text-left sm:text-center'}
                    style={{
                      textAlign: fixedDesktop ? 'center' : undefined,
                      color: fixedDesktop ? '#102338' : '#33516b',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {r.pos}
                  </div>

                  <div className={fixedDesktop ? '' : 'col-span-2 sm:col-span-1 sm:col-start-4 sm:row-start-1'}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        color: '#ffffff',
                        fontFamily: '"Prompt", "Noto Sans Thai", system-ui, sans-serif',
                        fontWeight: 600,
                        borderRadius: '12px',
                        padding: fixedDesktop ? '10px 14px' : '8px 12px',
                        textAlign: 'center',
                        background: meta.igGradient,
                      }}
                    >
                      <StatusIcon status={status} color={meta.igColor} size={fixedDesktop ? 26 : 20} />
                      <span>{meta.label}</span>
                      {sub && <span style={{ fontWeight: 500, opacity: 0.95 }}>{sub}</span>}
                    </div>
                  </div>
                </div>

                {lv && (
                  <div
                    style={{
                      borderTop: '1px dashed #c4daec',
                      paddingTop: '8px',
                      fontSize: '0.88em',
                      color: '#33516b',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px',
                    }}
                  >
                    <span>
                      {verb} {metaWhen} ({days} วัน)
                    </span>
                    {note && (
                      <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>รายละเอียด: {note}</span>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          justifyContent: 'center',
          fontSize: fixedDesktop ? '19px' : '14px',
        }}
      >
        <span
          style={{
            background: '#ffffff',
            border: '1px solid #b7d6ee',
            borderRadius: '999px',
            padding: '4px 16px',
            fontWeight: 500,
            color: '#16324b',
          }}
        >
          ทั้งหมด{' '}
          <strong
            style={{
              fontFamily: '"Prompt", "Noto Sans Thai", system-ui, sans-serif',
              fontVariantNumeric: 'tabular-nums',
              marginLeft: '4px',
            }}
          >
            {rows.length}
          </strong>
        </span>
        {STATUS_ORDER.map((k) => (
          <span
            key={k}
            style={{
              background: '#ffffff',
              border: '1px solid #b7d6ee',
              borderRadius: '999px',
              padding: '4px 16px',
              fontWeight: 500,
              color: '#16324b',
            }}
          >
            {STATUS_META[k].label}{' '}
            <strong
              style={{
                fontFamily: '"Prompt", "Noto Sans Thai", system-ui, sans-serif',
                fontVariantNumeric: 'tabular-nums',
                marginLeft: '4px',
              }}
            >
              {counts[k]}
            </strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export function InfographicModal({
  open,
  title,
  date,
  rows,
  leaves,
  isLive,
  onSaveToDrive,
  onClose,
  onToast,
}: InfographicModalProps) {
  const stageRef = useRef<HTMLDivElement>(null);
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

  const filename = `daily-status-report-${date || 'export'}.jpg`;

  async function handleSaveJpg() {
    if (saving || !stageRef.current) return;
    setSaving(true);
    try {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      await new Promise((r) => setTimeout(r, 150));

      const node = stageRef.current;
      const height = node.offsetHeight || 1200;
      const scale = Math.max(1, Math.min(2, Math.sqrt(14000000 / (1080 * height))));

      const canvas = await html2canvas(node, {
        scale,
        backgroundColor: '#d9ebf9',
        useCORS: true,
        logging: false,
        windowWidth: 1080,
        // ล้างสไตล์ oklch จาก Tailwind v4 ในสำเนาที่ clone เพื่อไม่ให้ html2canvas 1.4.x error
        onclone: (clonedDoc) => {
          clonedDoc.querySelectorAll('style').forEach((styleEl) => {
            if (styleEl.textContent && styleEl.textContent.includes('oklch')) {
              styleEl.textContent = styleEl.textContent.replace(/oklch\([^)]*\)/g, '#102338');
            }
          });
          clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((linkEl) => {
            const href = linkEl.getAttribute('href') || '';
            if (!href.includes('fonts.googleapis.com')) {
              linkEl.remove();
            }
          });
          const cloneRoot = clonedDoc.querySelector('[data-ig-stage="true"]') as HTMLElement | null;
          if (cloneRoot) {
            cloneRoot.style.position = 'static';
            cloneRoot.style.left = '0';
          }
          clonedDoc.querySelectorAll('.grid').forEach((el) => {
            (el as HTMLElement).style.display = 'grid';
          });
        },
      });

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', 0.92);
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

      if (isLive) {
        setSavingDrive(true);
        try {
          const res = await onSaveToDrive(dataUrl, filename);
          if (res.url && isValidHttpsUrl(res.url)) {
            setDriveUrl(res.url);
            onToast('เก็บสำเนาภาพ JPG ใน Google Drive เรียบร้อยแล้ว');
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
      onToast('สร้างภาพ JPG ไม่สำเร็จ กรุณาลองอีกครั้ง');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        data-ig-stage="true"
        aria-hidden="true"
        className="fixed -left-[20000px] top-0 w-[1080px] pointer-events-none"
      >
        <div ref={stageRef} className="w-[1080px]">
          <InfographicSheet title={title} date={date} rows={rows} leaves={leaves} fixedDesktop />
        </div>
      </div>

      <div
        role="dialog"
        aria-modal="true"
        aria-label="ภาพตัวอย่างสำหรับส่งออก"
        className="fixed inset-0 z-40 bg-slate-950/85 flex flex-col gap-3 p-4 sm:p-6"
      >
        <div className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 text-white">
          <p className="text-sm m-0">
            ภาพตัวอย่างพร้อมใช้งาน กด “บันทึกเป็น JPG” เพื่อสร้างภาพความละเอียดสูง (1080px)
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveJpg}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-display font-semibold cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>{saving ? 'กำลังสร้างภาพ…' : 'บันทึกเป็น JPG'}</span>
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
        <div className="flex-1 min-h-0 overflow-auto">
          <div className="w-full max-w-5xl mx-auto">
            <InfographicSheet title={title} date={date} rows={rows} leaves={leaves} />
          </div>
        </div>
      </div>

      {resultDataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ภาพที่สร้างแล้ว"
          className="fixed inset-0 z-50 bg-slate-950/95 flex flex-col gap-3 p-4 sm:p-6"
        >
          <p className="text-white text-sm text-center m-0">
            {isLive
              ? savingDrive
                ? 'สร้างภาพเสร็จแล้ว กำลังบันทึกสำเนาลง Google Drive…'
                : 'กด “ดาวน์โหลด JPG” หรือกดค้างที่รูปเพื่อบันทึก (เก็บสำเนาไว้ใน Google Drive ด้วย)'
              : 'กด “ดาวน์โหลด JPG” หรือกดค้างที่รูปเพื่อบันทึก'}
          </p>
          <div className="flex-1 min-h-0 overflow-auto flex justify-center items-start">
            <img
              src={resultDataUrl}
              alt="รายงานสถานภาพประจำวัน"
              className="max-w-full max-h-full h-auto rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <a
              href={resultBlobUrl}
              download={filename}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-display font-semibold min-h-[40px]"
            >
              <Download className="w-4 h-4" />
              <span>ดาวน์โหลด JPG</span>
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
