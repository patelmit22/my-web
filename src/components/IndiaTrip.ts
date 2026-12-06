import { esc } from '../utils/sanitize';

const TIME_ZONE = 'America/Chicago';
const DEPARTURE = { year: 2027, month: 2, day: 25 };
const FROM = 'Minneapolis MSP';
const DEST = 'Ahmedabad AMD';

const DEPARTURE_LABEL = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric'
}).format(new Date(Date.UTC(DEPARTURE.year, DEPARTURE.month - 1, DEPARTURE.day, 18, 0, 0)));

export interface IndiaDepartureStatus {
  phase: 'upcoming' | 'there';
  lead: string;
  when: string;
  from: string;
  dest: string;
  countdown: string;
}

/** Calendar date in America/Chicago, so the count follows Minneapolis rather than UTC. */
export function chicagoCalendarDate(now = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)?.value || '0');
  return { year: value('year'), month: value('month'), day: value('day') };
}

/** Whole days from today's Chicago date until the departure date. Negative after that date. */
export function daysUntilIndiaDeparture(now = new Date()): number {
  const today = chicagoCalendarDate(now);
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const departureUtc = Date.UTC(DEPARTURE.year, DEPARTURE.month - 1, DEPARTURE.day);
  return Math.round((departureUtc - todayUtc) / 86_400_000);
}

export function indiaDepartureStatus(now = new Date()): IndiaDepartureStatus {
  const days = daysUntilIndiaDeparture(now);
  if (days < 0) {
    return { phase: 'there', lead: 'In India', when: '', from: '', dest: '', countdown: '' };
  }
  return {
    phase: 'upcoming',
    lead: 'Leaving for India:',
    when: DEPARTURE_LABEL,
    from: FROM,
    dest: DEST,
    countdown: days === 0 ? 'today' : days === 1 ? '1 day to go' : `${days} days to go`
  };
}

const PLANE = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffedd5" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>`;

export function renderIndiaTrip(now = new Date()): string {
  const status = indiaDepartureStatus(now);
  return `<div class="india-trip glass rise" data-india-trip data-phase="${status.phase}" aria-live="polite">
    <div class="india-trip__mark" aria-hidden="true">${PLANE}</div>
    <div class="india-trip__copy">
      <p class="india-trip__title" data-india-title><span data-india-lead>${esc(status.lead)}</span><span class="india-trip__sep"> </span><span class="india-trip__when" data-india-when>${esc(status.when)}</span></p>
      <p class="india-trip__route" data-india-route><span class="india-trip__place" data-india-from>${esc(status.from)}</span><span data-india-joiner>${status.from ? ' to ' : ''}</span><span class="india-trip__place" data-india-dest>${esc(status.dest)}</span></p>
    </div>
    <p class="india-trip__count" data-india-count>${esc(status.countdown)}</p>
  </div>`;
}

export function mountIndiaTrip(root: ParentNode = document): () => void {
  const update = () => refreshIndiaTrip(root);
  update();
  const timer = window.setInterval(update, 60_000);
  return () => window.clearInterval(timer);
}

export function refreshIndiaTrip(root: ParentNode, now = new Date()): void {
  const trip = root.querySelector<HTMLElement>('[data-india-trip]');
  if (!trip) return;
  const status = indiaDepartureStatus(now);
  trip.dataset.phase = status.phase;
  setText(trip.querySelector('[data-india-lead]'), status.lead);
  setText(trip.querySelector('[data-india-when]'), status.when);
  setText(trip.querySelector('[data-india-from]'), status.from);
  setText(trip.querySelector('[data-india-joiner]'), status.from ? ' to ' : '');
  setText(trip.querySelector('[data-india-dest]'), status.dest);
  setText(trip.querySelector('[data-india-count]'), status.countdown);
}

function setText(node: Element | null, value: string): void {
  if (node && node.textContent !== value) node.textContent = value;
}
