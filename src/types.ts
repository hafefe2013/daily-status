export type StatusKey = 'work' | 'sick' | 'personal' | 'official';
export type LeaveType = 'sick' | 'personal' | 'official';
export type AppTab = 'report' | 'leave' | 'guide';
export type AppMode = 'live' | 'demo';

export interface StaffRow {
  id: string;
  name: string;
  pos: string;
  photoId?: string;
  photo?: string;
}

export interface LeaveRecord {
  id: string;
  pid: string;
  type: LeaveType;
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
  note: string;
  pname?: string;
  ppos?: string;
}

export interface ReportPayload {
  title: string;
  rows: Array<{ id: string; name: string; pos: string; photoId: string }>;
  leaves: Array<{
    id: string;
    pid: string;
    type: LeaveType;
    from: string;
    to: string;
    note: string;
    pname: string;
    ppos: string;
  }>;
}

export interface RemoteState {
  title: string;
  rev: number;
  rows: StaffRow[];
  leaves: LeaveRecord[];
  empty: boolean;
}

export interface LeaveStatRow {
  pid: string;
  n: string;
  p: string;
  gone: boolean;
  sick: number;
  personal: number;
  official: number;
  times: number;
}

export const DEFAULT_TITLE = 'รายงานสถานภาพการปฏิบัติงานประจำวัน';

export const STATUS_META: Record<
  StatusKey,
  {
    label: string;
    sub: string;
    badgeBg: string;
    badgeText: string;
    igColor: string;
    igGradient: string;
    chipDot: string;
  }
> = {
  work: {
    label: 'ปฏิบัติงาน',
    sub: 'ทำงานปกติ',
    badgeBg: 'bg-emerald-700',
    badgeText: 'text-white',
    igColor: '#1d9447',
    igGradient: 'linear-gradient(180deg,#2fb25a,#1d9447)',
    chipDot: 'bg-emerald-700',
  },
  sick: {
    label: 'ลาป่วย',
    sub: '',
    badgeBg: 'bg-red-700',
    badgeText: 'text-white',
    igColor: '#d13a33',
    igGradient: 'linear-gradient(180deg,#ec5249,#d13a33)',
    chipDot: 'bg-red-700',
  },
  personal: {
    label: 'ลากิจ',
    sub: '',
    badgeBg: 'bg-amber-700',
    badgeText: 'text-white',
    igColor: '#d97706',
    igGradient: 'linear-gradient(180deg,#f59e0b,#d97706)',
    chipDot: 'bg-amber-700',
  },
  official: {
    label: 'ราชการ',
    sub: '',
    badgeBg: 'bg-blue-700',
    badgeText: 'text-white',
    igColor: '#2f64d4',
    igGradient: 'linear-gradient(180deg,#4b86ec,#2f64d4)',
    chipDot: 'bg-blue-700',
  },
};

export const STATUS_ORDER: StatusKey[] = ['work', 'sick', 'personal', 'official'];
export const LEAVE_TYPES: LeaveType[] = ['sick', 'personal', 'official'];
