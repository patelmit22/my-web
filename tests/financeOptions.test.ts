import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderFinancePage, renderTxnModal } from '../src/pages/FinancePage';
import { state } from '../src/state/appState';
import type { Transaction } from '../src/types/models';
import { currency } from '../src/utils/format';
import {
  cashEffect,
  compareTxnsByTradeDateDesc,
  formatOptionAmount,
  isInCalendarMonth,
  optionTransactionsFromCsv,
  parseOptionAmount,
  parseOptionCsv,
  parseTradeDate,
  readOptionDraft,
  tradeDateKeyOf
} from '../src/utils/financeOptions';

function option(partial: Partial<Transaction> & Pick<Transaction, 'id' | 'amount' | 'date'>): Transaction {
  return {
    type: 'in',
    kind: 'option',
    name: partial.symbol ? `${partial.symbol} put` : 'option',
    by: 'me',
    ...partial
  };
}

describe('options trade dates', () => {
  it('accepts YYYY-MM-DD and MM/DD/YYYY and rejects other shapes', () => {
    assert.equal(parseTradeDate('2026-01-15'), '2026-01-15');
    assert.equal(parseTradeDate('01/03/2026'), '2026-01-03');
    assert.equal(parseTradeDate('1/3/2026'), '2026-01-03');
    assert.equal(parseTradeDate('2026-02-31'), null);
    assert.equal(parseTradeDate('15-01-2026'), null);
    assert.equal(parseTradeDate(''), null);
  });

  it('uses the trade date for the month, and the save timestamp when trade date is missing', () => {
    const savedInDecember = new Date(2026, 11, 18, 15).toISOString();
    const legacy = option({ id: 'legacy', amount: 20, date: savedInDecember });
    const traded = option({ id: 'traded', amount: -10, date: savedInDecember, tradeDate: '2026-01-04' });
    assert.equal(tradeDateKeyOf(legacy).startsWith('2026-12-'), true);
    assert.equal(isInCalendarMonth(legacy, 2026, 11), true);
    assert.equal(isInCalendarMonth(traded, 2026, 0), true);
    assert.equal(isInCalendarMonth(traded, 2026, 11), false);
  });

  it('sorts newest trade date first and keeps same-day saves in timestamp order', () => {
    const olderTrade = option({ id: 'old', amount: 1, tradeDate: '2026-01-02', date: '2026-12-18T00:00:00.000Z' });
    const newerTrade = option({ id: 'new', amount: 1, tradeDate: '2026-06-01', date: '2026-01-01T00:00:00.000Z' });
    const laterSave = option({ id: 'later', amount: 1, tradeDate: '2026-06-01', date: '2026-06-02T00:00:00.000Z' });
    const ordered = [olderTrade, newerTrade, laterSave].sort(compareTxnsByTradeDateDesc);
    assert.deepEqual(ordered.map(txn => txn.id), ['later', 'new', 'old']);
  });
});

describe('options amounts', () => {
  it('keeps negative premiums in the total and formats them as -$X.XX', () => {
    const premium = option({ id: 'premium', amount: 85, date: '2026-12-01T00:00:00.000Z' });
    const close = option({ id: 'close', amount: -40.5, date: '2026-12-02T00:00:00.000Z' });
    const spend = { id: 'food', type: 'out' as const, kind: 'spending' as const, name: 'food', amount: 12, date: '2026-12-03T00:00:00.000Z', by: 'me' as const };
    assert.equal(formatOptionAmount(-40.5), '-$40.50');
    assert.equal(formatOptionAmount(85), '+$85.00');
    assert.equal(currency(-40.5), '-$40.50');
    assert.equal(currency(85), '$85.00');
    assert.equal(parseOptionAmount('-$1,250.50'), -1250.5);
    assert.equal(parseOptionAmount('0'), null);
    assert.equal(cashEffect(premium) + cashEffect(close) + cashEffect(spend), 85 - 40.5 - 12);
  });
});

describe('options csv import', () => {
  it('parses the header, optional pending, quoted notes, and reports row errors', () => {
    const csv = [
      'date,symbol,type,amount,notes,pending',
      '2026-01-15,HIMS,put,-120.50,"buy, to close",true',
      '01/03/2026,GME,covered call,85.00,,false',
      'nope,SPY,call,0,bad,maybe'
    ].join('\n');
    const preview = parseOptionCsv(csv);
    assert.equal(preview.rows.length, 2);
    assert.equal(preview.rows[0].symbol, 'HIMS');
    assert.equal(preview.rows[0].amount, -120.5);
    assert.equal(preview.rows[0].notes, 'buy, to close');
    assert.equal(preview.rows[0].pending, true);
    assert.equal(preview.rows[1].date, '2026-01-03');
    assert.equal(preview.rows[1].optionType, 'covered_call');
    assert.equal(preview.rows[1].pending, false);
    assert.equal(preview.errors.length, 1);
    assert.match(preview.errors[0].message, /date must be YYYY-MM-DD or MM\/DD\/YYYY/);
    assert.match(preview.errors[0].message, /type must be covered call or put/);
    assert.equal(parseOptionCsv('symbol,amount\nHIMS,1').errors[0].message.includes('header must include'), true);
    const saved = optionTransactionsFromCsv(preview.rows, 'me', 1_700_000_000_000);
    assert.equal(saved[0].kind, 'option');
    assert.equal(saved[0].type, 'in');
    assert.equal(saved[0].tradeDate, '2026-01-15');
    assert.equal(saved[0].pending, true);
    assert.equal(saved[1].pending, undefined);
    assert.equal(saved[0].by, 'me');
    assert.notEqual(saved[0].id, saved[1].id);
  });

  it('reads a typed draft with a negative buy-to-close amount', () => {
    const parsed = readOptionDraft({
      tradeDate: '12/18/2026',
      symbol: 'hims',
      optionType: 'put',
      amount: '-15.2',
      note: 'buy to close',
      pending: true
    });
    assert.equal('error' in parsed, false);
    if ('error' in parsed) return;
    assert.equal(parsed.tradeDate, '2026-12-18');
    assert.equal(parsed.symbol, 'HIMS');
    assert.equal(parsed.amount, -15.2);
    assert.equal(parsed.pending, true);
  });
});

describe('finance options log view', () => {
  it('shows the trade date, pending badge, negative amount, edit, delete, and csv header', () => {
    const now = new Date();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const thisMonth = `${year}-${month}-02`;
    const html = renderFinancePage({
      ...state,
      financeView: 'personal',
      financeExpandedPanels: { 'personal-options': true },
      optionImportOpen: true,
      optionImportText: '',
      optionImportPreview: null,
      editingTxnId: null,
      txns: [
        option({ id: 'gme', symbol: 'GME', optionType: 'covered_call', amount: 100, tradeDate: '2020-01-01', date: now.toISOString(), name: 'GME covered call' }),
        option({ id: 'hims', symbol: 'HIMS', optionType: 'put', amount: -3.25, tradeDate: thisMonth, pending: true, note: 'buy to close', date: '2020-02-01T00:00:00.000Z', name: 'HIMS put' }),
        option({ id: 'tsla', symbol: 'TSLA', optionType: 'covered_call', amount: 1, date: now.toISOString(), name: 'TSLA covered call' }),
        option({ id: 'aapl', symbol: 'AAPL', optionType: 'covered_call', amount: 10, tradeDate: thisMonth, date: '2020-03-01T00:00:00.000Z', name: 'AAPL covered call' }),
        { id: 'food', type: 'out', kind: 'spending', name: 'groceries', amount: 5, date: now.toISOString(), by: 'me' }
      ]
    });
    assert.match(html, /options premium[\s\S]*-\$|options premium[\s\S]*\$7\.75/);
    assert.match(html, /\$7\.75/);
    assert.match(html, /\$102\.75/);
    assert.match(html, /-\$3\.25/);
    assert.match(html, /<span class="txn-badge">Pending<\/span>/);
    assert.match(html, /data-action="edit-txn" data-id="hims"/);
    assert.match(html, /data-action="delete-txn" data-id="hims"/);
    assert.match(html, />edit</);
    assert.match(html, />delete</);
    assert.equal(html.includes('data-action="edit-txn" data-id="food"'), false);
    assert.match(html, /data-action="delete-txn" data-id="food"/);
    assert.match(html, /date,symbol,type,amount,notes/);
    assert.ok(html.indexOf('HIMS') < html.indexOf('GME'));
    assert.match(html, /by trade date/);

    const editing = renderFinancePage({
      ...state,
      financeView: 'personal',
      editingTxnId: 'hims',
      optionDraft: { tradeDate: thisMonth, symbol: 'HIMS', optionType: 'put', amount: '-3.25', note: 'buy to close', pending: true },
      txns: [option({ id: 'hims', symbol: 'HIMS', optionType: 'put', amount: -3.25, tradeDate: thisMonth, pending: true, date: now.toISOString(), name: 'HIMS put' })]
    });
    assert.match(editing, /for="edit-tdate">trade date</);
    assert.match(editing, /YYYY-MM-DD or MM\/DD\/YYYY/);
    assert.match(editing, /id="edit-tdate-pick"/);
    assert.match(editing, />symbol</);
    assert.match(editing, />type</);
    assert.match(editing, /amount \(\$\)/);
    assert.match(editing, /notes \(optional\)/);
    assert.match(editing, /Pending/);
    assert.match(editing, /data-action="save-txn-edit"/);
    assert.match(editing, /data-action="cancel-txn-edit"/);
  });

  it('adds the trade date and pending fields on the option form only', () => {
    const optionModal = renderTxnModal('option');
    assert.match(optionModal, /trade date/);
    assert.match(optionModal, /YYYY-MM-DD or MM\/DD\/YYYY/);
    assert.match(optionModal, /id="m-tdate-pick"/);
    assert.match(optionModal, />symbol</);
    assert.match(optionModal, />type</);
    assert.match(optionModal, /covered call/);
    assert.match(optionModal, />put</);
    assert.match(optionModal, /amount \(\$\)/);
    assert.match(optionModal, /notes \(optional\)/);
    assert.match(optionModal, /> Pending</);
    assert.match(optionModal, /-\$X\.XX/);
    const spending = renderTxnModal('spending');
    assert.equal(spending.includes('trade date'), false);
    assert.equal(spending.includes('Pending'), false);
    assert.match(spending, /what did you spend on\?/);
  });

  it('no longer offers the Subway manager dashboard, whatever financeView is set to', () => {
    const personal = renderFinancePage({ ...state, financeView: 'personal', txns: [] });
    const subway = renderFinancePage({ ...state, financeView: 'subway', txns: [] });
    assert.equal(personal.includes('Subway manager cash'), false);
    assert.equal(subway.includes('Subway manager cash'), false);
    assert.match(personal, /My finance/);
    assert.match(subway, /My finance/);
  });
});
