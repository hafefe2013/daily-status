import ExcelJS from 'exceljs';
import { STATUS_META, type LeaveRecord, type LeaveStatRow, type LeaveType } from '../types';
import { diffDays, fiscalYearRange, shortDate, todayYmd } from './dateUtils';

const FONT = 'Tahoma';
const THIN = { style: 'thin' as const, color: { argb: 'FF9AA5B1' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function groupLeavesByPerson(
  leaves: LeaveRecord[],
  fyStart: string,
  fyEnd: string,
  filterType?: LeaveType,
): Map<string, LeaveRecord[]> {
  const map = new Map<string, LeaveRecord[]>();
  leaves.forEach((l) => {
    if (filterType && l.type !== filterType) return;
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

function formatLeaveCellText(
  lv: LeaveRecord,
  fyStart: string,
  fyEnd: string,
  includeTypeLabel: boolean,
): string {
  const clampedStart = lv.from < fyStart ? fyStart : lv.from;
  const clampedEnd = lv.to > fyEnd ? fyEnd : lv.to;
  const daysInFy = diffDays(clampedStart, clampedEnd);
  const isCrossFy = lv.from < fyStart || lv.to > fyEnd;
  const dateRange =
    lv.from === lv.to ? shortDate(lv.from) : `${shortDate(lv.from)} – ${shortDate(lv.to)}`;
  const dayText = isCrossFy ? `นับในปีงบฯ นี้ ${daysInFy} วัน` : `${daysInFy} วัน`;
  const prefix = includeTypeLabel ? `${STATUS_META[lv.type].label}: ` : '';
  const note = lv.note?.trim();
  return note
    ? `${prefix}${dateRange} (${dayText})\nหมายเหตุ: ${note}`
    : `${prefix}${dateRange} (${dayText})`;
}

function buildTypeSheet(
  wb: ExcelJS.Workbook,
  sheetName: string,
  tabColorArgb: string,
  headerFillArgb: string,
  detailFillArgb: string,
  reportTitle: string,
  fyLabel: string,
  fyStart: string,
  fyEnd: string,
  type: LeaveType,
  rows: LeaveStatRow[],
  leaves: LeaveRecord[],
) {
  const label = STATUS_META[type].label;
  const leavesByPid = groupLeavesByPerson(leaves, fyStart, fyEnd, type);
  const maxLeaveCols = Math.max(1, ...rows.map((s) => (leavesByPid.get(s.pid) || []).length));
  const baseCols = 5;
  const totalCols = baseCols + maxLeaveCols;

  const ws = wb.addWorksheet(sheetName, {
    views: [{ showGridLines: false }],
    properties: { tabColor: { argb: tabColorArgb } },
    pageSetup: {
      orientation: totalCols > 6 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
    },
  });

  ws.columns = [
    { width: 7 },
    { width: 32 },
    { width: 28 },
    { width: 15 },
    { width: 11 },
    ...Array.from({ length: maxLeaveCols }, () => ({ width: 30 })),
  ];

  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `สถิติ${label}${reportTitle ? ' - ' + reportTitle : ''}`;
  titleCell.font = { name: FONT, size: 15, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 26;

  ws.mergeCells(2, 1, 2, totalCols);
  const subCell = ws.getCell(2, 1);
  subCell.value = `ประจำ${fyLabel} (ข้อมูล ณ วันที่ ${shortDate(todayYmd())})`;
  subCell.font = { name: FONT, size: 11 };
  subCell.alignment = { horizontal: 'center' };

  const headers = [
    'ที่',
    'ชื่อ-สกุล',
    'ตำแหน่ง',
    `รวม${label} (วัน)`,
    'ครั้ง',
    ...Array.from({ length: maxLeaveCols }, (_, i) => `ครั้งที่ ${i + 1}\n(เริ่ม – สิ้นสุด)`),
  ];
  const hr = ws.getRow(4);
  headers.forEach((h, i) => {
    hr.getCell(i + 1).value = h;
  });
  hr.height = 32;
  for (let c = 1; c <= totalCols; c++) {
    const cell = hr.getCell(c);
    cell.font = { name: FONT, size: 11, bold: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: c > baseCols ? detailFillArgb : headerFillArgb },
    };
    cell.border = BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }

  const first = 5;
  let totalDays = 0;
  let totalTimes = 0;

  rows.forEach((s, i) => {
    const n = first + i;
    const r = ws.getRow(n);
    const personLeaves = leavesByPid.get(s.pid) || [];
    const personDays = s[type];
    const personTimes = personLeaves.length;
    totalDays += personDays;
    totalTimes += personTimes;

    // ใส่ข้อความเป็น string ปกติ ป้องกันการตีความเป็นสูตรโดย Excel
    r.getCell(1).value = i + 1;
    r.getCell(2).value = `${s.n || '-'}${s.gone ? ' (ไม่อยู่ในรายชื่อแล้ว)' : ''}`;
    r.getCell(3).value = s.p || '';
    r.getCell(4).value = personDays;
    r.getCell(5).value = personTimes;

    for (let k = 0; k < maxLeaveCols; k++) {
      const lv = personLeaves[k];
      r.getCell(baseCols + 1 + k).value = lv ? formatLeaveCellText(lv, fyStart, fyEnd, false) : '';
    }

    for (let c = 1; c <= totalCols; c++) {
      const cell = r.getCell(c);
      cell.border = BORDER;
      cell.font = { name: FONT, size: c > baseCols ? 10 : 11, bold: c === 4 };
      cell.alignment = {
        horizontal: c === 2 || c === 3 || c > baseCols ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
    }
  });

  const last = first + Math.max(rows.length, 1) - 1;
  const tn = rows.length ? last + 1 : first;
  const tr = ws.getRow(tn);
  tr.getCell(1).value = '';
  tr.getCell(2).value = 'รวมทั้งหมด';
  tr.getCell(3).value = '';
  tr.getCell(4).value = rows.length
    ? { formula: `SUM(D${first}:D${last})`, result: totalDays }
    : 0;
  tr.getCell(5).value = rows.length
    ? { formula: `SUM(E${first}:E${last})`, result: totalTimes }
    : 0;

  for (let c = 1; c <= totalCols; c++) {
    const cc = tr.getCell(c);
    cc.border = BORDER;
    cc.font = { name: FONT, size: 11, bold: true };
    cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F3F5' } };
    cc.alignment = { horizontal: c === 2 ? 'left' : 'center', vertical: 'middle' };
  }
}

export async function exportLeaveStatsToExcel(
  title: string,
  fiscalYear: number,
  rows: LeaveStatRow[],
  leaves: LeaveRecord[] = [],
): Promise<void> {
  const { beYear, start: fyStart, end: fyEnd } = fiscalYearRange(fiscalYear);
  const fyLabel = `ปีงบประมาณ พ.ศ. ${beYear} (${shortDate(fyStart)} ถึง ${shortDate(fyEnd)})`;

  const leavesByPid = groupLeavesByPerson(leaves, fyStart, fyEnd);
  const maxLeaveCols = Math.max(1, ...rows.map((s) => (leavesByPid.get(s.pid) || []).length));
  const baseCols = 8;
  const totalCols = baseCols + maxLeaveCols;

  const wb = new ExcelJS.Workbook();

  // แผ่นงาน 1: สรุปรวมทุกประเภท
  const ws = wb.addWorksheet('สถิติการลา (รวม)', {
    views: [{ showGridLines: false }],
    properties: { tabColor: { argb: 'FF1F6FD1' } },
    pageSetup: {
      orientation: totalCols > 8 ? 'landscape' : 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      paperSize: 9,
    },
  });

  ws.columns = [
    { width: 7 },
    { width: 32 },
    { width: 28 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 14 },
    { width: 10 },
    ...Array.from({ length: maxLeaveCols }, () => ({ width: 30 })),
  ];

  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `สถิติการลา${title ? ' - ' + title : ''}`;
  titleCell.font = { name: FONT, size: 15, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 26;

  ws.mergeCells(2, 1, 2, totalCols);
  const subCell = ws.getCell(2, 1);
  subCell.value = `ประจำ${fyLabel} (ข้อมูล ณ วันที่ ${shortDate(todayYmd())})`;
  subCell.font = { name: FONT, size: 11 };
  subCell.alignment = { horizontal: 'center' };

  const headers = [
    'ที่',
    'ชื่อ-สกุล',
    'ตำแหน่ง',
    'ลาป่วย (วัน)',
    'ลากิจ (วัน)',
    'ราชการ (วัน)',
    'รวม (วัน)',
    'ครั้ง',
    ...Array.from({ length: maxLeaveCols }, (_, i) => `ครั้งที่ ${i + 1}\n(เริ่ม – สิ้นสุด)`),
  ];
  const hr = ws.getRow(4);
  headers.forEach((h, i) => {
    hr.getCell(i + 1).value = h;
  });
  hr.height = 32;
  for (let c = 1; c <= totalCols; c++) {
    const cell = hr.getCell(c);
    cell.font = { name: FONT, size: 11, bold: true };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: c > baseCols ? 'FFE8F3FD' : 'FFD9EBF9' },
    };
    cell.border = BORDER;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }

  const first = 5;
  const tot = { sick: 0, personal: 0, official: 0, times: 0 };

  rows.forEach((s, i) => {
    const n = first + i;
    const r = ws.getRow(n);
    const all = s.sick + s.personal + s.official;
    tot.sick += s.sick;
    tot.personal += s.personal;
    tot.official += s.official;
    tot.times += s.times;

    // ใส่ข้อความเป็น string ปกติ ป้องกันการตีความเป็นสูตรโดย Excel
    r.getCell(1).value = i + 1;
    r.getCell(2).value = `${s.n || '-'}${s.gone ? ' (ไม่อยู่ในรายชื่อแล้ว)' : ''}`;
    r.getCell(3).value = s.p || '';
    r.getCell(4).value = s.sick;
    r.getCell(5).value = s.personal;
    r.getCell(6).value = s.official;
    r.getCell(7).value = { formula: `SUM(D${n}:F${n})`, result: all };
    r.getCell(8).value = s.times;

    const personLeaves = leavesByPid.get(s.pid) || [];
    for (let k = 0; k < maxLeaveCols; k++) {
      const lv = personLeaves[k];
      r.getCell(baseCols + 1 + k).value = lv ? formatLeaveCellText(lv, fyStart, fyEnd, true) : '';
    }

    for (let c = 1; c <= totalCols; c++) {
      const cell = r.getCell(c);
      cell.border = BORDER;
      cell.font = { name: FONT, size: c > baseCols ? 10 : 11, bold: c === 7 };
      cell.alignment = {
        horizontal: c === 2 || c === 3 || c > baseCols ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
    }
  });

  const last = first + Math.max(rows.length, 1) - 1;
  const tn = rows.length ? last + 1 : first;
  const tr = ws.getRow(tn);
  tr.getCell(1).value = '';
  tr.getCell(2).value = 'รวมทั้งหมด';
  tr.getCell(3).value = '';

  const colKeys: Array<['D' | 'E' | 'F' | 'G' | 'H', keyof typeof tot | null]> = [
    ['D', 'sick'],
    ['E', 'personal'],
    ['F', 'official'],
    ['G', null],
    ['H', 'times'],
  ];

  colKeys.forEach(([col, key]) => {
    const res = key ? tot[key] : tot.sick + tot.personal + tot.official;
    tr.getCell(col).value = rows.length
      ? { formula: `SUM(${col}${first}:${col}${last})`, result: res }
      : 0;
  });

  for (let c = 1; c <= totalCols; c++) {
    const cc = tr.getCell(c);
    cc.border = BORDER;
    cc.font = { name: FONT, size: 11, bold: true };
    cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F3F5' } };
    cc.alignment = { horizontal: c === 2 ? 'left' : 'center', vertical: 'middle' };
  }

  // แผ่นงาน 2–4: แยกตามประเภท ลากิจ / ลาป่วย / ราชการ
  buildTypeSheet(
    wb,
    'ลาป่วย',
    'FFD13A33',
    'FFFCE4E3',
    'FFFFF2F1',
    title,
    fyLabel,
    fyStart,
    fyEnd,
    'sick',
    rows,
    leaves,
  );
  buildTypeSheet(
    wb,
    'ลากิจ',
    'FFEC8D11',
    'FFFEF0D6',
    'FFFFF8EB',
    title,
    fyLabel,
    fyStart,
    fyEnd,
    'personal',
    rows,
    leaves,
  );
  buildTypeSheet(
    wb,
    'ราชการ',
    'FF2F64D4',
    'FFDBEAFE',
    'FFEFF6FF',
    title,
    fyLabel,
    fyStart,
    fyEnd,
    'official',
    rows,
    leaves,
  );

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `leave-statistics-fy${beYear}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
