// Protects the Atlas "protected" section behind a short passcode. The PIN
// itself is never stored anywhere - only a SHA-256 hash goes to Firebase, and
// the "unlocked this session" flag lives in sessionStorage so it clears when
// the browser/tab closes rather than staying unlocked forever on a shared
// device.

const UNLOCK_KEY = 'atlasProtectedUnlocked';

export async function hashPin(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(pin);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function isAtlasUnlockedThisSession(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === '1';
  } catch {
    return false;
  }
}

export function markAtlasUnlockedThisSession(): void {
  try {
    sessionStorage.setItem(UNLOCK_KEY, '1');
  } catch {
    // Storage unavailable (private mode, etc.) - the unlock just won't
    // survive a reload, which is the safe direction to fail in.
  }
}

export function clearAtlasUnlock(): void {
  try {
    sessionStorage.removeItem(UNLOCK_KEY);
  } catch {
    // ignore
  }
}
