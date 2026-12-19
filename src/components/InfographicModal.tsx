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

const FONT_DISPLAY = '"Prompt", "Noto Sans Thai", system-ui, sans-serif';
const FONT_BODY = '"Sarabun", "Noto Sans Thai", system-ui, sans-serif';

/**
 * Use explicit hex/rgba values and inline layout styles inside the infographic sheet
 * so html2canvas 1.4.x never trips over Tailwind v4 oklch() tokens and matches the
 * original 1080px Prompt + Sarabun layout pixel-for-pixel.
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

  // Exact proportions from the original Apps Script report (.ig font-size: 22px on 1080px)
  const base = fixedDesktop ? 22 : 15;
  const em = (v: number) => `${Number((v * base).toFixed(2))}px`;

  return (
    <div
      className="ig-canvas"
      style={{
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: em(1),
        padding: `${em(1.5)} ${em(1.5)} ${em(1.7)}`,
        borderRadius: fixedDesktop ? '0px' : em(1.2),
        fontFamily: FONT_BODY,
        fontSize: `${base}px`,
        lineHeight: 1.5,
        color: '#102338',
        background:
          'radial-gradient(circle at 0% 0%, #ffffff 0, rgba(255,255,255,0) 38%), radial-gradient(circle at 100% 100%, #b6daf4 0, rgba(182,218,244,0) 45%), linear-gradient(180deg, #e8f3fd, #cde5f8)',
      }}
    >
      <h2
        style={{
          boxSizing: 'border-box',
          margin: 0,
          textAlign: 'center',
          fontFamily: FONT_DISPLAY,
          fontWeight: 700,
          fontSize: em(2.1),
          lineHeight: 1.25,
          color: '#0c1a2a',
          textShadow: `0 0 ${em(0.25)} #ffffff, 0 0 ${em(0.52)} #ffffff, 0 ${em(0.084)} ${em(0.25)} rgba(12,26,42,0.25)`,
          textWrap: 'balance',
        }}
      >
        {title || 'รายงานสถานภาพการปฏิบัติงานประจำวัน'}
      </h2>

      {dateParts && (
        <div
          style={{
            boxSizing: 'border-box',
            alignSelf: 'center',
            fontFamily: FONT_DISPLAY,
            fontWeight: 600,
            color: '#ffffff',
            textAlign: 'center',
            borderRadius: '999px',
            padding: `${em(0.16)} ${em(1.62)}`,
            fontSize: em(1.35),
            lineHeight: 1.5,
            background: 'linear-gradient(180deg, #3b8bf0, #1c5ccc)',
            boxShadow: `0 ${em(0.2)} ${em(0.675)} rgba(28, 92, 204, 0.35)`,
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
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          gap: em(0.6),
          borderRadius: em(1),
          padding: em(0.8),
          background: 'rgba(255,255,255,0.55)',
          border: '1px solid #b7d6ee',
        }}
      >
        <div
          className={fixedDesktop ? '' : 'hidden sm:grid'}
          style={{
            boxSizing: 'border-box',
            display: fixedDesktop ? 'grid' : undefined,
            gridTemplateColumns: `minmax(0,1.9fr) ${em(3.7)} minmax(0,1.1fr) minmax(0,1.7fr)`,
            columnGap: em(0.8),
            padding: `0 ${em(1)}`,
            fontFamily: FONT_BODY,
            fontWeight: 600,
            fontSize: em(1.05),
            lineHeight: 1.5,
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
          <div style={{ textAlign: 'center', color: '#4c6b88', padding: em(1), fontFamily: FONT_BODY }}>
            ยังไม่มีรายชื่อ
          </div>
        ) : (
          items.map(({ r, idx, status, lv, days, sub, metaWhen, verb, note }) => {
            const meta = STATUS_META[status];
            return (
              <div
                key={r.id}
                style={{
                  boxSizing: 'border-box',
                  background: '#ffffff',
                  borderRadius: em(0.85),
                  padding: `${em(0.55)} ${em(1)}`,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: em(0.4),
                  boxShadow: `0 ${em(0.1)} ${em(0.4)} rgba(20,60,100,0.1)`,
                }}
              >
                <div
                  className={
                    fixedDesktop
                      ? ''
                      : 'grid grid-cols-[48px_minmax(0,1fr)] sm:grid-cols-[minmax(0,1.9fr)_56px_minmax(0,1.1fr)_minmax(0,1.7fr)]'
                  }
                  style={
                    fixedDesktop
                      ? {
                          boxSizing: 'border-box',
                          display: 'grid',
                          gridTemplateColumns: `minmax(0,1.9fr) ${em(3.7)} minmax(0,1.1fr) minmax(0,1.7fr)`,
                          columnGap: em(0.8),
                          alignItems: 'center',
                        }
                      : { boxSizing: 'border-box', columnGap: em(0.8), rowGap: em(0.25), alignItems: 'center' }
                  }
                >
                  <div
                    className={fixedDesktop ? '' : 'col-start-2 sm:col-start-1 sm:row-start-1'}
                    style={{
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: em(0.6),
                      fontFamily: FONT_BODY,
                      fontWeight: 500,
                      fontSize: em(1.1),
                      lineHeight: 1.5,
                      color: '#102338',
                      minWidth: 0,
                      overflowWrap: 'anywhere',
                    }}
                  >
                    <span
                      style={{
                        color: '#4c6b88',
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                        fontFamily: FONT_BODY,
                      }}
                    >
                      {idx + 1}.
                    </span>
                    <span style={{ fontFamily: FONT_BODY }}>{r.name || '-'}</span>
                  </div>

                  <div
                    className={fixedDesktop ? '' : 'col-start-1 row-start-1 row-span-2 sm:col-start-2 sm:row-span-1'}
                    style={{
                      boxSizing: 'border-box',
                      width: fixedDesktop ? em(3.4) : '48px',
                      height: fixedDesktop ? em(3.4) : '48px',
                      justifySelf: 'center',
                    }}
                  >
                    {r.photo ? (
                      <img
                        src={r.photo}
                        alt={r.name || 'รูปพนักงาน'}
                        referrerPolicy="no-referrer"
                        style={{
                          boxSizing: 'border-box',
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          objectPosition: 'top center',
                          borderRadius: '999px',
                          display: 'block',
                          border: `${em(0.12)} solid #ffffff`,
                          boxShadow: `0 ${em(0.08)} ${em(0.3)} rgba(20,60,100,0.3)`,
                        }}
                      />
                    ) : (
                      <InfographicAvatarFallback name={r.name} />
                    )}
                  </div>

                  <div
                    className={fixedDesktop ? '' : 'col-start-2 sm:col-start-3 sm:row-start-1 text-left sm:text-center'}
                    style={{
                      boxSizing: 'border-box',
                      textAlign: fixedDesktop ? 'center' : undefined,
                      fontFamily: FONT_BODY,
                      fontWeight: 400,
                      fontSize: em(1.1),
                      lineHeight: 1.5,
                      color: fixedDesktop ? '#102338' : '#4c6b88',
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {r.pos}
                  </div>

                  <div
                    className={fixedDesktop ? '' : 'col-span-2 sm:col-span-1 sm:col-start-4 sm:row-start-1'}
                    style={{ boxSizing: 'border-box' }}
                  >
                    <div
                      style={{
                        boxSizing: 'border-box',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: em(0.45),
                        color: '#ffffff',
                        fontFamily: FONT_DISPLAY,
                        fontWeight: 600,
                        fontSize: em(1),
                        lineHeight: 1.4,
                        borderRadius: em(0.75),
                        minHeight: em(2.5),
                        padding: `${em(0.3)} ${em(0.7)}`,
                        textAlign: 'center',
                        background: meta.igGradient,
                      }}
                    >
                      <StatusIcon status={status} color={meta.igColor} size={fixedDesktop ? 32 : 22} />
                      <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600 }}>{meta.label}</span>
                      {sub && (
                        <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 500, opacity: 1 }}>{sub}</span>
                      )}
                    </div>
                  </div>
                </div>

                {lv && (
                  <div
                    style={{
                      boxSizing: 'border-box',
                      borderTop: '1px dashed #c4daec',
                      paddingTop: em(0.45),
                      fontFamily: FONT_BODY,
                      fontSize: em(0.88),
                      lineHeight: 1.5,
                      color: '#33516b',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: em(0.15),
                    }}
                  >
                    <span style={{ fontFamily: FONT_BODY }}>
                      {verb}
                      {metaWhen} ({days} วัน)
                    </span>
                    {note && (
                      <span style={{ fontFamily: FONT_BODY, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        รายละเอียด: {note}
                      </span>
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
          boxSizing: 'border-box',
          display: 'flex',
          flexWrap: 'wrap',
          gap: em(0.5),
          justifyContent: 'center',
          fontFamily: FONT_BODY,
          fontSize: em(0.95),
          lineHeight: 1.5,
        }}
      >
        <span
          style={{
            boxSizing: 'border-box',
            background: '#ffffff',
            border: '1px solid #b7d6ee',
            borderRadius: '999px',
            padding: `${em(0.15)} ${em(0.9)}`,
            fontFamily: FONT_BODY,
            fontWeight: 500,
            color: '#16324b',
          }}
        >
          ทั้งหมด
          <strong
            style={{
              fontFamily: FONT_DISPLAY,
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              marginLeft: em(0.3),
            }}
          >
            {rows.length}
          </strong>
        </span>
        {STATUS_ORDER.map((k) => (
          <span
            key={k}
            style={{
              boxSizing: 'border-box',
              background: '#ffffff',
              border: '1px solid #b7d6ee',
              borderRadius: '999px',
              padding: `${em(0.15)} ${em(0.9)}`,
              fontFamily: FONT_BODY,
              fontWeight: 500,
              color: '#16324b',
            }}
          >
            {STATUS_META[k].label}
            <strong
              style={{
                fontFamily: FONT_DISPLAY,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                marginLeft: em(0.3),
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

  async function waitFonts() {
    const ps: Promise<unknown>[] = [];
    try {
      if (document.fonts && document.fonts.load) {
        const sample = 'รายงานสถานภาพการปฏิบัติงานประจำวัน วันศุกร์ที่ ธันวาคม 0123456789 กขคง';
        ps.push(
          document.fonts.load('700 46px Prompt', sample),
          document.fonts.load('600 30px Prompt', sample),
          document.fonts.load('500 22px Prompt', sample),
          document.fonts.load('400 24px Sarabun', sample),
          document.fonts.load('500 24px Sarabun', sample),
          document.fonts.load('600 24px Sarabun', sample),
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

  async function handleSaveJpg() {
    if (saving || !stageRef.current) return;
    setSaving(true);
    try {
      await waitFonts();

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
        // พร้อมคง Google Fonts (Prompt/Sarabun) และรีเซ็ต box-sizing/line-height ให้ตรงต้นฉบับ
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

          const resetStyle = clonedDoc.createElement('style');
          resetStyle.textContent = `
            *, *::before, *::after { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; font-family: ${FONT_BODY}; font-size: 16px; line-height: 1.5; background: #d9ebf9; }
            svg { display: block; }
            img[src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"] { display: inline !important; }
          `;
          clonedDoc.head.appendChild(resetStyle);

          const cloneRoot = clonedDoc.querySelector('[data-ig-stage="true"]') as HTMLElement | null;
          if (cloneRoot) {
            cloneRoot.style.position = 'absolute';
            cloneRoot.style.left = '0';
            cloneRoot.style.top = '0';
            cloneRoot.style.width = '1080px';
          }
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
        style={{
          position: 'fixed',
          left: '-20000px',
          top: 0,
          width: '1080px',
          pointerEvents: 'none',
        }}
      >
        <div ref={stageRef} style={{ width: '1080px' }}>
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
