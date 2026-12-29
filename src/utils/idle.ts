/** Run work after the first paint. Falls back when the browser has no idle callback. */
export function onIdle(work: () => void, timeout = 1200): void {
  const schedule = typeof requestIdleCallback === 'function' ? requestIdleCallback : null;
  if (schedule) schedule(() => work(), { timeout });
  else setTimeout(work, 1);
}
