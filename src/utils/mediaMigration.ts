/**
 * One-time move of old inline photos and clips into Firebase Storage.
 *
 * NOT wired into the app yet, and must not run until Mit says yes: it
 * rewrites every Atlas entry, Work task and Game record that still holds
 * base64 media. Run `planInlineMediaMove()` first; it only reads and
 * reports. `moveInlineMedia()` then, record by record:
 *   1. uploads each inline file to Storage under media/<collection>/<id>/,
 *   2. only after every upload for that record succeeded, writes the new
 *      url/storagePath into the record and drops the base64 copy in one
 *      update, so a record is never left half-moved,
 *   3. leaves the record untouched if any upload fails, and reports it.
 * Fun vault packs already use Storage; their rare inline fallbacks are
 * counted in the plan but not moved.
 */
import { db } from '../api/firebaseClient';
import { uploadRecordMedia } from '../api/storageApi';
import type { AtlasMedia } from '../types/models';

type Folder = 'entries' | 'tasks' | 'games';
const FOLDERS: Folder[] = ['entries', 'tasks', 'games'];

export interface MediaMovePlan {
  records: number;
  files: number;
  approxMegabytes: number;
  byCollection: Record<Folder | 'funPacks', { records: number; files: number }>;
}

export interface MediaMoveResult {
  movedRecords: number;
  movedFiles: number;
  failed: Array<{ collection: Folder; id: string; error: string }>;
}

interface RawRecord {
  media?: AtlasMedia[];
  cover?: string;
}

export async function planInlineMediaMove(): Promise<MediaMovePlan> {
  const plan: MediaMovePlan = {
    records: 0,
    files: 0,
    approxMegabytes: 0,
    byCollection: {
      entries: { records: 0, files: 0 },
      tasks: { records: 0, files: 0 },
      games: { records: 0, files: 0 },
      funPacks: { records: 0, files: 0 }
    }
  };
  let bytes = 0;
  for (const folder of FOLDERS) {
    const snap = await db.ref(folder).once('value');
    snap.forEach(child => {
      const record = (child.val() || {}) as RawRecord;
      const inline = inlineItems(record);
      if (inline.length) {
        plan.byCollection[folder].records += 1;
        plan.byCollection[folder].files += inline.length;
        inline.forEach(item => { bytes += item.data.length * 0.75; });
      }
    });
  }
  const packs = await db.ref('funPacks').once('value');
  packs.forEach(child => {
    const files = ((child.val() || {}).files || []) as Array<{ data?: string; dataChunks?: string[] }>;
    const inline = files.filter(file => file.data || file.dataChunks?.length);
    if (inline.length) {
      plan.byCollection.funPacks.records += 1;
      plan.byCollection.funPacks.files += inline.length;
      inline.forEach(file => { bytes += (file.data?.length || file.dataChunks?.join('').length || 0) * 0.75; });
    }
  });
  for (const folder of FOLDERS) {
    plan.records += plan.byCollection[folder].records;
    plan.files += plan.byCollection[folder].files;
  }
  plan.approxMegabytes = Math.round((bytes / 1024 / 1024) * 10) / 10;
  return plan;
}

export async function moveInlineMedia(onProgress?: (label: string) => void): Promise<MediaMoveResult> {
  const result: MediaMoveResult = { movedRecords: 0, movedFiles: 0, failed: [] };
  for (const folder of FOLDERS) {
    const snap = await db.ref(folder).once('value');
    const records: Array<{ id: string; record: RawRecord }> = [];
    snap.forEach(child => {
      if (child.key) records.push({ id: child.key, record: (child.val() || {}) as RawRecord });
    });
    for (const { id, record } of records) {
      if (!inlineItems(record).length) continue;
      onProgress?.(`${folder}: ${id}`);
      try {
        const updates: Record<string, unknown> = {};
        let moved = 0;
        const media = record.media || [];
        const nextMedia: AtlasMedia[] = [];
        for (let i = 0; i < media.length; i += 1) {
          const item = media[i];
          if (item.data && !item.url) {
            const stored = await uploadRecordMedia(dataUrlToFile(item.data, item.name || `${item.type}-${i + 1}`), folder, id, i);
            nextMedia.push({ type: item.type, url: stored.url, storagePath: stored.storagePath, ...(item.name ? { name: item.name } : {}) });
            moved += 1;
          } else {
            nextMedia.push(item);
          }
        }
        if (moved) updates[`${folder}/${id}/media`] = nextMedia;
        if (folder === 'games' && record.cover?.startsWith('data:')) {
          const stored = await uploadRecordMedia(dataUrlToFile(record.cover, 'cover'), 'games', `${id}-cover`, 0);
          updates[`${folder}/${id}/cover`] = stored.url;
          moved += 1;
        }
        await db.ref().update(updates);
        result.movedRecords += 1;
        result.movedFiles += moved;
      } catch (error) {
        result.failed.push({ collection: folder, id, error: error instanceof Error ? error.message : String(error) });
      }
    }
  }
  return result;
}

function inlineItems(record: RawRecord): Array<{ data: string }> {
  const items: Array<{ data: string }> = (record.media || [])
    .filter(item => item.data && !item.url)
    .map(item => ({ data: item.data as string }));
  if (record.cover?.startsWith('data:')) items.push({ data: record.cover });
  return items;
}

/** Decode a base64 data URL without fetch(), which the site's CSP blocks for data: URLs. */
function dataUrlToFile(dataUrl: string, name: string): File {
  const [header, body = ''] = dataUrl.split(',', 2);
  const type = /data:([^;]+)/.exec(header)?.[1] || 'application/octet-stream';
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const ext = type.split('/')[1]?.split('+')[0] || 'bin';
  const fileName = /\.[a-z0-9]+$/i.test(name) ? name : `${name}.${ext}`;
  return new File([bytes], fileName, { type });
}
