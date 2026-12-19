import type { StaffRow } from '../types';

const PHOTO_CACHE_KEY = 'daily-status-report-photo-cache-v1';
const MAX_CACHED_PHOTOS = 150;

type PhotoCacheMap = Record<string, string>;

function readCache(): PhotoCacheMap {
  try {
    const raw = localStorage.getItem(PHOTO_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as PhotoCacheMap) : {};
  } catch {
    return {};
  }
}

function writeCache(map: PhotoCacheMap): void {
  try {
    localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify(map));
  } catch {
    // หากพื้นที่ localStorage เต็ม ให้เก็บแค่รายการล่าสุดครึ่งหนึ่งแทนที่จะเกิด error
    try {
      const entries = Object.entries(map);
      const trimmed = Object.fromEntries(entries.slice(-Math.max(10, Math.floor(entries.length / 2))));
      localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify(trimmed));
    } catch {
      // ข้ามการแคชในเครื่องหากเบราว์เซอร์ไม่อนุญาต
    }
  }
}

/**
 * เติมรูปจากแคชในเครื่องตาม photoId ล่าสุดจาก Google Sheet
 * และคืนค่ารายการ photoId ที่ยังไม่มีในเครื่อง (หรือเปลี่ยนใหม่) เพื่อดึงเพิ่มเติมในพื้นหลัง
 */
export function hydrateRowsFromPhotoCache(rows: StaffRow[]): {
  rows: StaffRow[];
  missingIds: string[];
} {
  const cache = readCache();
  const activeIds = new Set<string>();
  const missingIds: string[] = [];
  let cacheDirty = false;

  const hydrated = rows.map((r) => {
    if (!r.photoId) return r;
    activeIds.add(r.photoId);
    if (r.photo) {
      if (cache[r.photoId] !== r.photo) {
        cache[r.photoId] = r.photo;
        cacheDirty = true;
      }
      return r;
    }
    const cached = cache[r.photoId];
    if (cached && /^data:image\//.test(cached)) {
      return { ...r, photo: cached };
    }
    missingIds.push(r.photoId);
    return r;
  });

  // ลบรูปเก่าที่ไม่อยู่ในชีตล่าสุดแล้ว เพื่อให้แคชสะอาดและไม่กินพื้นที่เครื่อง
  for (const key of Object.keys(cache)) {
    if (!activeIds.has(key)) {
      delete cache[key];
      cacheDirty = true;
    }
  }

  if (cacheDirty) {
    const entries = Object.entries(cache);
    const bounded = entries.length > MAX_CACHED_PHOTOS
      ? Object.fromEntries(entries.slice(-MAX_CACHED_PHOTOS))
      : cache;
    writeCache(bounded);
  }

  return { rows: hydrated, missingIds };
}

export function savePhotosToCache(photos: Record<string, string>): void {
  const entries = Object.entries(photos).filter(([, val]) => /^data:image\//.test(val));
  if (!entries.length) return;
  const cache = readCache();
  for (const [id, dataUrl] of entries) {
    if (id) cache[id] = dataUrl;
  }
  const all = Object.entries(cache);
  const bounded = all.length > MAX_CACHED_PHOTOS
    ? Object.fromEntries(all.slice(-MAX_CACHED_PHOTOS))
    : cache;
  writeCache(bounded);
}

export function removePhotoFromCache(photoId: string): void {
  if (!photoId) return;
  const cache = readCache();
  if (photoId in cache) {
    delete cache[photoId];
    writeCache(cache);
  }
}
