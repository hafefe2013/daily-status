import type { RemoteState, ReportPayload } from '../types';
import { isValidAppsScriptUrl } from './dateUtils';

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  error?: string;
  unauthorized?: boolean;
  conflict?: boolean;
  needsSetup?: boolean;
  data?: T;
  token?: string;
  rev?: number;
  fileId?: string;
  id?: string;
  url?: string;
  configured?: boolean;
  photos?: Record<string, string>;
}

async function callGas<T = Record<string, unknown>>(
  apiUrl: string,
  body: Record<string, unknown>,
): Promise<ApiResult<T>> {
  const url = apiUrl.trim();
  if (!isValidAppsScriptUrl(url)) {
    throw new Error('URL ของ Google Apps Script ต้องขึ้นต้นด้วย https://script.google.com/ และลงท้ายด้วย /exec');
  }

  // ส่งด้วย Content-Type: text/plain เพื่อหลีกเลี่ยง CORS preflight บน Google Apps Script
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`ไม่สามารถติดต่อ Apps Script ได้ (HTTP ${res.status})`);
  }

  const text = await res.text();
  try {
    return JSON.parse(text) as ApiResult<T>;
  } catch {
    throw new Error(
      'Apps Script ตอบกลับไม่ใช่ JSON (ตรวจสอบว่า Deploy เป็น Web App และตั้ง Who has access เป็น Anyone แล้ว)',
    );
  }
}

export async function gasPing(apiUrl: string): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'ping' });
}

export async function gasLogin(
  apiUrl: string,
  password: string,
  includeState = true,
): Promise<ApiResult<RemoteState>> {
  return callGas<RemoteState>(apiUrl, { action: 'login', password, includeState });
}

export async function gasLogout(apiUrl: string, token: string): Promise<void> {
  try {
    await callGas(apiUrl, { action: 'logout', token });
  } catch {
    // ปล่อยผ่านถ้าออฟไลน์
  }
}

export async function gasGetState(
  apiUrl: string,
  token: string,
  includePhotos = false,
): Promise<ApiResult<RemoteState>> {
  return callGas<RemoteState>(apiUrl, { action: 'getState', token, includePhotos });
}

export async function gasGetPhotos(
  apiUrl: string,
  token: string,
  photoIds: string[],
): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'getPhotos', token, photoIds });
}

export async function gasSaveState(
  apiUrl: string,
  token: string,
  payload: ReportPayload,
  baseRev: number,
): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'saveState', token, payload, baseRev });
}

export async function gasUploadPhoto(
  apiUrl: string,
  token: string,
  pid: string,
  dataUrl: string,
  oldId: string,
): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'uploadPhoto', token, pid, dataUrl, oldId });
}

export async function gasDeletePhoto(apiUrl: string, token: string, photoId: string): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'deletePhoto', token, photoId });
}

export async function gasSaveExport(
  apiUrl: string,
  token: string,
  dataUrl: string,
  filename: string,
): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'saveExport', token, dataUrl, filename });
}

export async function gasChangePassword(
  apiUrl: string,
  token: string,
  currentPassword: string,
  newPassword: string,
): Promise<ApiResult> {
  return callGas(apiUrl, { action: 'changePassword', token, currentPassword, newPassword });
}

/* ---------- Demo local password hashing (Web Crypto SHA-256 + salt) ---------- */

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function hashLocalPassword(password: string, existingSalt?: string): Promise<{ salt: string; hash: string }> {
  const saltBytes = new Uint8Array(16);
  if (!existingSalt) crypto.getRandomValues(saltBytes);
  const salt = existingSalt || toHex(saltBytes.buffer);
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return { salt, hash: toHex(digest) };
}

export async function verifyLocalPassword(password: string, salt: string, expectedHash: string): Promise<boolean> {
  const { hash } = await hashLocalPassword(password, salt);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) {
    diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}
