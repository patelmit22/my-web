import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  formatHrvDelta,
  greenRecoveryStreak,
  heartBand,
  heartWords,
  homeWhoopCopy,
  hrvVersusAverage,
  quoteForDate,
  recoveryBand,
  recoveryWords,
  sleepBand,
  sleepWords,
  weekStrain
} from '../src/utils/whoopBands';

describe('home bento numbers', () => {
  it('counts a green recovery streak and an HRV delta from real days', () => {
    assert.equal(greenRecoveryStreak([
      { date: '2026-12-08', score: 80 },
      { date: '2026-12-07', score: 70 },
      { date: '2026-12-06', score: 40 }
    ], '2026-12-08'), 2);
    assert.equal(greenRecoveryStreak([{ date: '2026-12-07', score: 90 }], '2026-12-08'), 1);
    assert.equal(hrvVersusAverage(92, [80, 84]), 10);
    assert.equal(formatHrvDelta(10), 'HRV +10 ms vs 7-day avg');
    assert.equal(formatHrvDelta(-4), 'HRV −4 ms vs 7-day avg');
    assert.equal(weekStrain([4.2, 6.1]), 10.3);
    assert.equal(quoteForDate('2026-12-08'), quoteForDate('2026-12-08'));
  });
});

describe('WHOOP bands', () => {
  it('turns sleep performance into gentle words', () => {
    assert.equal(sleepBand(92), 'good');
    assert.equal(sleepBand(85), 'good');
    assert.equal(sleepBand(70), 'okay');
    assert.equal(sleepBand(84), 'okay');
    assert.equal(sleepBand(69), 'low');
    assert.equal(sleepBand(null), 'unknown');
    assert.equal(sleepWords('good'), 'Sleep is in good condition');
    assert.equal(sleepWords('okay'), 'Sleep was alright — nothing to force');
    assert.equal(sleepWords('low'), 'Sleep was light — be kind today');
  });

  it('uses WHOOP green, yellow, and red recovery bands', () => {
    assert.equal(recoveryBand(67), 'good');
    assert.equal(recoveryBand(100), 'good');
    assert.equal(recoveryBand(66), 'okay');
    assert.equal(recoveryBand(34), 'okay');
    assert.equal(recoveryBand(33), 'low');
    assert.equal(recoveryWords('good'), "You're recovered and ready to push");
    assert.equal(recoveryWords('okay'), 'Recovery is okay — keep the day measured');
    assert.equal(recoveryWords('low'), 'Recovery is low — keep today easy');
  });

  it('compares heart rate and HRV with the earlier days', () => {
    const earlier = [
      { restingHr: 60, hrv: 40 },
      { restingHr: 62, hrv: 42 },
      { restingHr: 58, hrv: 38 }
    ];
    assert.equal(heartBand({ restingHr: 58, hrv: 48 }, earlier), 'good');
    assert.equal(heartBand({ restingHr: 70, hrv: 30 }, earlier), 'low');
    assert.equal(heartBand({ restingHr: 61, hrv: 37 }, earlier), 'okay');
    assert.equal(heartBand({ restingHr: 58, hrv: null }, []), 'unknown');
    assert.equal(heartWords('good'), 'My heart is in good condition');
    assert.equal(heartWords('low'), 'Heart wants a quieter day');
  });

  it('builds the home card copy from the newest day', () => {
    const copy = homeWhoopCopy([
      { date: '2026-12-08', strain: 8, recovery: { score: 80, restingHr: 55, hrvRmssdMilli: 50 }, sleep: { performance: 90 } },
      { date: '2026-12-07', strain: 10, recovery: { score: 40, restingHr: 62, hrvRmssdMilli: 36 }, sleep: { performance: 60 } }
    ]);
    assert.equal(copy.sleep, 'Sleep is in good condition');
    assert.equal(copy.recovery, "You're recovered and ready to push");
    assert.equal(copy.heart, 'My heart is in good condition');
  });
});
