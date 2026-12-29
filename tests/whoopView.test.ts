import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderHomeWhoop, renderTrainWhoop } from '../src/components/WhoopSummary';

const ready = {
  role: 'me' as const,
  status: 'ready' as const,
  notice: null,
  reason: null,
  summary: {
    connected: true,
    days: [
      { date: '2026-12-08', cycleId: 2, start: '2026-12-08T10:00:00.000Z', end: null, strain: 8, recovery: { score: 80, restingHr: 55, hrvRmssdMilli: 50 }, sleep: { durationMilli: 28_000_000, performance: 90, nap: false, stages: null } },
      { date: '2026-12-07', cycleId: 1, start: '2026-12-07T10:00:00.000Z', end: null, strain: 10, recovery: { score: 40, restingHr: 62, hrvRmssdMilli: 36 }, sleep: { durationMilli: 25_000_000, performance: 60, nap: false, stages: null } }
    ]
  }
};

describe('WHOOP views', () => {
  it('hides the home cards from the other allowlisted user', () => {
    assert.equal(renderHomeWhoop({ ...ready, role: 'her' }), '');
    assert.equal(renderTrainWhoop({ ...ready, role: 'her' }), '');
  });

  it('uses live numbers in one home bento and keeps a short train strip', () => {
    const home = renderHomeWhoop(ready, { today: '2026-12-08', visitDate: '2026-12-20' });
    assert.match(home, /WHOOP · TODAY/);
    assert.match(home, /80%/);
    assert.match(home, /7h 47m/);
    assert.match(home, /90% performance/);
    assert.match(home, /55/);
    assert.match(home, /HRV 50 ms/);
    assert.match(home, /Open full WHOOP page/);
    assert.match(home, /Green-recovery streak/);
    assert.match(home, /has-event/);
    assert.equal(home.includes('View WHOOP'), false);
    const train = renderTrainWhoop(ready);
    assert.match(train, /ready to push/);
    assert.match(train, /Open full WHOOP page/);
  });

  it('offers connect when WHOOP is not linked and stays quiet on an error', () => {
    const connect = renderHomeWhoop({ role: 'me', status: 'ready', notice: null, reason: null, summary: { connected: false, reason: 'not_linked' } });
    assert.match(connect, /Connect WHOOP/);
    assert.equal(connect.includes('whoop-cards'), false);
    const quiet = renderTrainWhoop({ role: 'me', status: 'error', notice: null, reason: null, summary: null });
    assert.match(quiet, /quiet right now/);
    assert.equal(quiet.includes('whoop-today__facts'), false);
    const coded = renderTrainWhoop({ role: 'me', status: 'ready', notice: 'error', reason: 'state_missing', summary: { connected: false, reason: 'not_linked' } });
    assert.match(coded, /WHOOP did not connect\./);
    assert.match(coded, /\(state_missing\)/);
    const revoked = renderHomeWhoop({ role: 'me', status: 'ready', notice: null, reason: null, summary: { connected: false, reason: 'revoked', detail: 'data_unauthorized' } });
    assert.match(revoked, /\(data_unauthorized\)/);
  });
});
