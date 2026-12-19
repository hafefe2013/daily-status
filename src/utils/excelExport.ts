import ExcelJS from 'exceljs';
import type { LeaveStatRow } from '../types';
import { shortDate, todayYmd } from './dateUtils';

export async function exportLeaveStatsToExcel(
  title: string,
  lvYear: number,
  rows: LeaveStatRow[],
): Promise<void> {
  const FONT = 'Tahoma';
  const thin = { style: 'thin' as const, color: { argb: 'FF9AA5B1' } };
  const border = { top: thin, left: thin, bottom: thin, right: thin };

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('สถิติการลา', {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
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
  ];

  const yr = `พ.ศ. ${lvYear + 543}`;
  ws.mergeCells('A1:H1');
  const titleCell = ws.getCell('A1');
  titleCell.value = `สถิติการลา${title ? ' - ' + title : ''}`;
  titleCell.font = { name: FONT, size: 15, bold: true };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 26;

  ws.mergeCells('A2:H2');
  const subCell = ws.getCell('A2');
  subCell.value = `ประจำปี ${yr} (ข้อมูล ณ วันที่ ${shortDate(todayYmd())})`;
  subCell.font = { name: FONT, size: 11 };
  subCell.alignment = { horizontal: 'center' };

  const headers = ['ที่', 'ชื่อ-สกุล', 'ตำแหน่ง', 'ลาป่วย (วัน)', 'ลากิจ (วัน)', 'ราชการ (วัน)', 'รวม (วัน)', 'ครั้ง'];
  const hr = ws.getRow(4);
  headers.forEach((h, i) => {
    hr.getCell(i + 1).value = h;
  });
  hr.height = 24;
  hr.eachCell((cell) => {
    cell.font = { name: FONT, size: 11, bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9EBF9' } };
    cell.border = border;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });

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

    for (let c = 1; c <= 8; c++) {
      const cell = r.getCell(c);
      cell.border = border;
      cell.font = { name: FONT, size: 11, bold: c === 7 };
      cell.alignment = { horizontal: c === 2 || c === 3 ? 'left' : 'center', vertical: 'middle', wrapText: true };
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

  for (let c = 1; c <= 8; c++) {
    const cc = tr.getCell(c);
    cc.border = border;
    cc.font = { name: FONT, size: 11, bold: true };
    cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F3F5' } };
    cc.alignment = { horizontal: c === 2 ? 'left' : 'center', vertical: 'middle' };
  }

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `leave-statistics-${lvYear}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
