import type { AtlasMedia } from '../types/models';
import { uploadRecordMedia } from '../api/storageApi';

const MAX_VIDEO_BYTES = 8 * 1024 * 1024;

export interface MediaPick {
  type: AtlasMedia['type'];
  file: File;
  prev: string;
  name: string;
}

export function fileToPick(file: File): MediaPick {
  return {
    type: file.type.startsWith('video') ? 'video' : 'image',
    file,
    prev: URL.createObjectURL(file),
    name: file.name
  };
}

export function releasePicks(picks: MediaPick[]): void {
  picks.forEach(pick => URL.revokeObjectURL(pick.prev));
}

export function compressImage(file: File, max = 900, quality = 0.75): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let { width, height } = img;
      if (width > max || height > max) {
        if (width > height) {
          height = Math.round((height * max) / width);
          width = max;
        } else {
          width = Math.round((width * max) / height);
          height = max;
        }
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = url;
  });
}

export function compressImageFile(file: File, name: string, max = 900, quality = 0.75): Promise<File> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let { width, height } = img;
      if (width > max || height > max) {
        if (width > height) {
          height = Math.round((height * max) / width);
          width = max;
        } else {
          width = Math.round((width * max) / height);
          height = max;
        }
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error(`Could not compress ${file.name}`));
          return;
        }
        resolve(new File([blob], name, { type: 'image/jpeg', lastModified: Date.now() }));
      }, 'image/jpeg', quality);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Could not read ${file.name}`));
    };
    img.src = url;
  });
}

export function videoToData(file: File): Promise<string> {
  if (file.size > MAX_VIDEO_BYTES) {
    const mb = Math.round((file.size / 1024 / 1024) * 10) / 10;
    throw new Error(`Video "${file.name}" is ${mb} MB. Keep videos under 8 MB so Firebase storage stays healthy.`);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = event => resolve(String(event.target?.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export interface MediaTarget {
  folder: 'entries' | 'tasks' | 'games';
  recordId: string;
}

/**
 * Turn picked files into media records. With a target, each file goes to
 * Firebase Storage and the record keeps only its URL. If Storage refuses or
 * times out, that one file falls back to the old inline base64 save, so a
 * Storage problem never loses a photo.
 */
export async function serializeMedia(
  picks: MediaPick[],
  onProgress: (label: string) => void,
  target?: MediaTarget
): Promise<AtlasMedia[]> {
  const media: AtlasMedia[] = [];
  for (let i = 0; i < picks.length; i += 1) {
    onProgress(`processing ${i + 1}/${picks.length}...`);
    const pick = picks[i];
    if (pick.type === 'video') assertVideoSize(pick.file);
    if (target) {
      try {
        const file = pick.type === 'image'
          ? await compressImageFile(pick.file, jpegName(pick.name))
          : pick.file;
        const stored = await uploadRecordMedia(file, target.folder, target.recordId, i, percent => {
          onProgress(`uploading ${i + 1}/${picks.length} (${percent}%)...`);
        });
        media.push({ type: pick.type, url: stored.url, storagePath: stored.storagePath, name: pick.name });
        continue;
      } catch (error) {
        console.warn('Storage upload failed, saving this file inline instead', error);
      }
    }
    const data = pick.type === 'image' ? await compressImage(pick.file) : await videoToData(pick.file);
    media.push({ type: pick.type, data, name: pick.name });
  }
  return media;
}

function assertVideoSize(file: File): void {
  if (file.size > MAX_VIDEO_BYTES) {
    const mb = Math.round((file.size / 1024 / 1024) * 10) / 10;
    throw new Error(`Video "${file.name}" is ${mb} MB. Keep videos under 8 MB so Firebase storage stays healthy.`);
  }
}

function jpegName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '') || 'photo';
  return `${base}.jpg`;
}
