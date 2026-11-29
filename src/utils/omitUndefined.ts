// Firebase Realtime Database rejects `undefined` anywhere in a write.
// Drop those keys so optional fields can be missing. `null`, `''`, `0`, and `false` stay.
export function omitUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.filter(item => item !== undefined).map(item => omitUndefined(item)) as T;
  }
  if (value !== null && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, child]) => {
      if (child !== undefined) cleaned[key] = omitUndefined(child);
    });
    return cleaned as T;
  }
  return value;
}
