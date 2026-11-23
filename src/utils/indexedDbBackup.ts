import JSZip from 'jszip';
import type { BackupSessionRecord } from '../types/photobooth';
import { dataUrlToBlob } from './canvasRenderer';

const DB_NAME = 'LensaBoothBackupDB';
const DB_VERSION = 1;
const STORE_SESSIONS = 'sessions';

let dbPromise: Promise<IDBDatabase> | null = null;

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      const alreadyPersisted = await navigator.storage.persisted?.();
      if (alreadyPersisted) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Gracefully ignore in restricted contexts
  }
  return false;
}

function openBackupDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        const store = db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Gagal membuka IndexedDB backup.'));
    };
  });

  return dbPromise;
}

/**
 * Upserts a session backup record in IndexedDB silently in the background.
 */
export async function saveSessionBackup(record: BackupSessionRecord): Promise<void> {
  const db = await openBackupDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SESSIONS, 'readwrite');
    tx.objectStore(STORE_SESSIONS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menyimpan backup sesi.'));
  });
}

/**
 * Lists all saved sessions newest-first.
 */
export async function listSessionBackups(): Promise<BackupSessionRecord[]> {
  const db = await openBackupDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SESSIONS, 'readonly');
    const store = tx.objectStore(STORE_SESSIONS);
    const req = store.getAll();
    req.onsuccess = () => {
      const records = (req.result as BackupSessionRecord[]) ?? [];
      records.sort((a, b) => b.createdAt - a.createdAt);
      resolve(records);
    };
    req.onerror = () => reject(req.error ?? new Error('Gagal membaca riwayat backup.'));
  });
}

export async function deleteSessionBackup(sessionId: string): Promise<void> {
  const db = await openBackupDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SESSIONS, 'readwrite');
    tx.objectStore(STORE_SESSIONS).delete(sessionId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal menghapus sesi backup.'));
  });
}

export async function clearAllBackups(): Promise<void> {
  const db = await openBackupDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SESSIONS, 'readwrite');
    tx.objectStore(STORE_SESSIONS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Gagal membersihkan semua riwayat backup.'));
  });
}

export interface BackupStats {
  sessionCount: number;
  stripCount: number;
  estimatedMB: number;
}

export function computeBackupStats(sessions: BackupSessionRecord[]): BackupStats {
  let stripCount = 0;
  let totalBytes = 0;

  for (const session of sessions) {
    stripCount += session.strips.length;
    for (const strip of session.strips) {
      // Base64 size approximation
      totalBytes += Math.round((strip.dataUrl.length * 3) / 4);
    }
    if (session.gifs) {
      for (const gif of session.gifs) {
        totalBytes += Math.round((gif.dataUrl.length * 3) / 4);
      }
    }
  }

  return {
    sessionCount: sessions.length,
    stripCount,
    estimatedMB: Number((totalBytes / (1024 * 1024)).toFixed(2)),
  };
}

/**
 * Packages all IndexedDB backup strips and animated GIFs into a single structured .ZIP archive via JSZip.
 */
export async function buildAllBackupsZip(sessions: BackupSessionRecord[]): Promise<Blob> {
  const zip = new JSZip();

  sessions.forEach((session, sIdx) => {
    const dt = new Date(session.createdAt);
    const dateStamp = [
      dt.getFullYear(),
      String(dt.getMonth() + 1).padStart(2, '0'),
      String(dt.getDate()).padStart(2, '0'),
      '_',
      String(dt.getHours()).padStart(2, '0'),
      String(dt.getMinutes()).padStart(2, '0'),
    ].join('');

    const folderName = `Sesi_${String(sessions.length - sIdx).padStart(2, '0')}_${dateStamp}_${session.layoutId}`;
    const folder = zip.folder(folderName);
    if (!folder) return;

    session.strips.forEach((strip) => {
      const blob = dataUrlToBlob(strip.dataUrl);
      folder.file(`strip-${strip.stripIndex}.png`, blob);
    });

    if (session.gifs && session.gifs.length > 0) {
      session.gifs.forEach((gif) => {
        const blob = dataUrlToBlob(gif.dataUrl);
        folder.file(`animasi-pose-${gif.stripIndex}.gif`, blob);
      });
    }
  });

  return zip.generateAsync({ type: 'blob' });
}
