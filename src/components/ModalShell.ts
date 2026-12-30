// This is imported statically from app.ts (the lightbox/toast markup has to
// be in the DOM from first paint). It's split out from Modals.ts on purpose:
// Modals.ts holds renderModals(), which dynamically imports the Atlas/
// Finance/Work/Games pages to keep those out of the main bundle. A static
// import of anything from Modals.ts pulls the whole module - and everything
// it dynamically imports - into the main chunk, defeating that split.
export function renderModalShell(): string {
  return `<div class="lb" id="lb" data-action="close-lightbox"><button class="lb-x" data-action="close-lightbox">×</button><button class="lb-nav lb-p" data-action="lightbox-nav" data-dir="-1">‹</button><img class="lb-img" id="lb-img"><button class="lb-nav lb-n" data-action="lightbox-nav" data-dir="1">›</button></div>
    <div class="toast" id="toast"></div>`;
}
