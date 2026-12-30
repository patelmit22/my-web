const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let lastFocused: HTMLElement | null = null;

export function openModal(id: string): void {
  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.add('open');
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const first = modal.querySelector<HTMLElement>(FOCUSABLE);
  (first || modal).focus({ preventScroll: true });
}

export function closeModal(id: string): void {
  const modal = document.getElementById(id);
  if (!modal) return;
  const wasOpen = modal.classList.contains('open');
  modal.classList.remove('open');
  if (wasOpen) {
    lastFocused?.focus({ preventScroll: true });
    lastFocused = null;
  }
}

/**
 * Keeps Tab/Shift+Tab cycling inside whichever `.modal-backdrop` is open,
 * instead of leaking focus out to the page underneath. Call this from a
 * document-level keydown listener; it's a no-op unless a modal is open and
 * Tab was the key pressed.
 */
export function trapModalTab(event: KeyboardEvent): void {
  if (event.key !== 'Tab') return;
  const modal = document.querySelector<HTMLElement>('.modal-backdrop.open');
  if (!modal) return;
  const focusable = Array.from(modal.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (!focusable.length) { event.preventDefault(); return; }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !modal.contains(active)) { event.preventDefault(); last.focus(); }
  } else if (active === last || !modal.contains(active)) {
    event.preventDefault(); first.focus();
  }
}
