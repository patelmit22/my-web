import type { AppState } from '../state/appState';
import type { FinanceKind, Transaction } from '../types/models';
import {
  cashEffect,
  compareTxnsByTradeDateDesc,
  draftFromOption,
  financeKindOf,
  formatOptionAmount,
  formatTradeDateLabel,
  isInCalendarMonth,
  optionTypeLabel,
  todayTradeDate,
  type OptionDraft
} from '../utils/financeOptions';
import { currency, fmtDate } from '../utils/format';
import { esc } from '../utils/sanitize';

const stores: Record<string, string> = {
  walmart: 'Walmart',
  maple_grove: 'Maple Grove',
  brooklyn_park: 'Brooklyn Park'
};

const CSV_HEADER = 'date,symbol,type,amount,notes';

function sum(txns: Transaction[], predicate: (txn: Transaction) => boolean): number {
  return txns.filter(predicate).reduce((total, txn) => total + Number(txn.amount || 0), 0);
}

export function renderFinancePage(state: AppState): string {
  const now = new Date();
  const month = now.getMonth();
  const year = now.getFullYear();
  const monthTxns = state.txns.filter(txn => isInCalendarMonth(txn, year, month));
  const personalTxns = state.txns.filter(txn => {
    const kind = financeKindOf(txn);
    return kind === 'option' || kind === 'spending' || kind === 'general';
  });
  const subwayTxns = state.txns.filter(txn => financeKindOf(txn) === 'subway_cash' || financeKindOf(txn) === 'subway_expense');
  const optionMo = monthTxns.filter(txn => financeKindOf(txn) === 'option').reduce((total, txn) => total + cashEffect(txn), 0);
  const spendingMo = sum(monthTxns, txn => {
    const kind = financeKindOf(txn);
    return txn.type === 'out' && (kind === 'spending' || kind === 'general');
  });
  const subwayCashMo = sum(monthTxns, txn => financeKindOf(txn) === 'subway_cash');
  const subwayExpenseMo = sum(monthTxns, txn => financeKindOf(txn) === 'subway_expense');
  const personalBalance = personalTxns.reduce((total, txn) => total + cashEffect(txn), 0);
  const subwayBalance = subwayTxns.reduce((total, txn) => total + cashEffect(txn), 0);
  const personalOptionTxns = state.txns.filter(txn => financeKindOf(txn) === 'option');
  const personalSpendingTxns = state.txns.filter(txn => financeKindOf(txn) === 'spending' || (financeKindOf(txn) === 'general' && txn.type === 'out'));
  const subwayCashTxns = state.txns.filter(txn => financeKindOf(txn) === 'subway_cash');
  const subwayExpenseTxns = state.txns.filter(txn => financeKindOf(txn) === 'subway_expense');
  const isPersonal = state.financeView === 'personal';

  return `<section class="page active" id="page-finance">
    <div class="page-header"><div><div class="page-title">Finance</div><div class="page-sub">two separate dashboards, one clean money history.</div></div></div>
    <div class="finance-view-tabs" role="tablist" aria-label="Finance dashboard">
      <button class="finance-view-tab ${isPersonal ? 'active' : ''}" data-action="finance-view" data-view="personal" role="tab" aria-selected="${isPersonal}">
        <span class="finance-view-icon personal">$</span><span><strong>My finance</strong><small>options and spending</small></span>
      </button>
      <button class="finance-view-tab ${!isPersonal ? 'active subway' : ''}" data-action="finance-view" data-view="subway" role="tab" aria-selected="${!isPersonal}">
        <span class="finance-view-icon subway">S</span><span><strong>Subway</strong><small>store cash and expenses</small></span>
      </button>
    </div>
    ${isPersonal ? `<div class="finance-section-block finance-dashboard personal-dashboard">
      <div class="finance-section-head">
        <div>
          <div class="finance-eyebrow">personal dashboard</div>
          <div class="section-title">My finance</div>
          <div class="finance-section-sub">Covered calls, puts, and your regular personal spending.</div>
        </div>
        <div class="finance-section-actions">
          <button class="finance-action compact" data-action="open-txn-modal" data-kind="option">+ option premium</button>
          <button class="finance-action compact" data-action="open-txn-modal" data-kind="spending">+ spending</button>
        </div>
      </div>
      ${renderTrendCard('Personal cash flow', personalBalance, personalOptionTxns, personalSpendingTxns, 'premium earned', 'money spent')}
      <div class="kpi-row finance-kpi-row">
        <div class="kpi"><div class="kpi-label">personal balance</div><div class="kpi-value ${personalBalance >= 0 ? 'pos' : 'neg'}">${currency(personalBalance)}</div><div class="kpi-change">all time</div></div>
        <div class="kpi"><div class="kpi-label">options premium</div><div class="kpi-value ${optionMo >= 0 ? 'pos' : 'neg'}">${currency(optionMo)}</div><div class="kpi-change">covered calls + puts this month, by trade date</div></div>
        <div class="kpi"><div class="kpi-label">personal spent</div><div class="kpi-value neg">${currency(spendingMo)}</div><div class="kpi-change">this month</div></div>
      </div>
      ${renderOptionImport(state)}
      <div class="finance-grid">
        ${renderPanel(state, 'Options: covered calls & puts', personalOptionTxns, 'option', 'personal-options')}
        ${renderPanel(state, 'Spending', personalSpendingTxns, 'spending', 'personal-spending')}
      </div>
    </div>` : `<div class="finance-section-block finance-dashboard subway-section">
      <div class="finance-section-head">
        <div>
          <div class="finance-eyebrow subway">manager dashboard</div>
          <div class="section-title">Subway manager cash</div>
          <div class="finance-section-sub">Cash collected and expenses for Walmart, Maple Grove, and Brooklyn Park stores.</div>
        </div>
        <div class="finance-section-actions">
          <button class="finance-action compact" data-action="open-txn-modal" data-kind="subway_cash">+ Subway cash</button>
          <button class="finance-action compact" data-action="open-txn-modal" data-kind="subway_expense">+ Subway expense</button>
        </div>
      </div>
      ${renderTrendCard('Subway cash flow', subwayBalance, subwayCashTxns, subwayExpenseTxns, 'cash collected', 'store expenses', true)}
      <div class="kpi-row finance-kpi-row subway-kpi-row">
        <div class="kpi"><div class="kpi-label">Subway net</div><div class="kpi-value ${subwayBalance >= 0 ? 'pos' : 'neg'}">${currency(subwayBalance)}</div><div class="kpi-change">cash minus expenses, all time</div></div>
        <div class="kpi"><div class="kpi-label">Subway cash</div><div class="kpi-value pos">${currency(subwayCashMo)}</div><div class="kpi-change">collected this month</div></div>
        <div class="kpi"><div class="kpi-label">Subway expenses</div><div class="kpi-value neg">${currency(subwayExpenseMo)}</div><div class="kpi-change">this month</div></div>
      </div>
      <div class="finance-grid subway-grid">
        ${renderPanel(state, 'Cash collected', subwayCashTxns, 'subway_cash', 'subway-cash')}
        ${renderPanel(state, 'Store expenses', subwayExpenseTxns, 'subway_expense', 'subway-expenses')}
      </div>
    </div>`}
  </section>`;
}

function renderTrendCard(title: string, balance: number, income: Transaction[], spending: Transaction[], incomeLabel: string, spendingLabel: string, subway = false): string {
  const months = recentMonths(income, spending);
  const max = Math.max(1, ...months.flatMap(month => [month.income, month.spending]));
  return `<div class="finance-trend-card ${subway ? 'subway' : ''}">
    <div class="finance-trend-summary">
      <div class="finance-eyebrow">${title}</div>
      <strong class="finance-trend-balance ${balance >= 0 ? 'pos' : 'neg'}">${currency(balance)}</strong>
      <span>current all-time balance</span>
      <div class="finance-trend-legend"><i class="income"></i>${incomeLabel}<i class="spending"></i>${spendingLabel}</div>
    </div>
    <div class="finance-trend-chart" aria-label="Last four months cash flow">
      ${months.map(month => `<div class="finance-trend-month">
        <div class="finance-bars"><i class="income" style="height:${barHeight(month.income, max)}%"></i><i class="spending" style="height:${barHeight(month.spending, max)}%"></i></div>
        <span>${month.label}</span>
      </div>`).join('')}
    </div>
  </div>`;
}

function recentMonths(income: Transaction[], spending: Transaction[]): Array<{ label: string; income: number; spending: number }> {
  const now = new Date();
  return Array.from({ length: 4 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (3 - index), 1);
    const matchesMonth = (txn: Transaction) => isInCalendarMonth(txn, date.getFullYear(), date.getMonth());
    return {
      label: date.toLocaleDateString('en-US', { month: 'short' }),
      income: income.filter(matchesMonth).reduce((total, txn) => total + cashEffect(txn), 0),
      spending: sum(spending, matchesMonth)
    };
  });
}

function barHeight(value: number, max: number): number {
  return value > 0 ? Math.max(8, Math.round((value / max) * 100)) : 3;
}

function renderPanel(state: AppState, title: string, txns: Transaction[], kind: FinanceKind, panelKey: string): string {
  const expanded = Boolean(state.financeExpandedPanels[panelKey]);
  const ordered = [...txns].sort(compareTxnsByTradeDateDesc);
  const visible = expanded ? ordered : ordered.slice(0, 5);
  const rows = visible.length
    ? visible.map(txn => renderTxnRow(state, txn)).join('')
    : `<div class="empty-inline">no entries yet</div>`;
  return `<div class="finance-panel">
    <div class="finance-panel-head"><div class="section-title">${title}</div><button class="btn-ghost small" data-action="open-txn-modal" data-kind="${kind}">+ add</button></div>
    <div class="txn-list">${rows}</div>
    ${ordered.length > 5 ? `<button class="finance-show-all" data-action="toggle-finance-panel" data-panel="${panelKey}">${expanded ? 'show recent 5' : `show all ${ordered.length}`}</button>` : ''}
  </div>`;
}

function renderOptionImport(state: AppState): string {
  const preview = state.optionImportPreview;
  const ready = Boolean(preview && preview.rows.length && !preview.errors.length);
  const errorRows = preview?.errors.length ?? 0;
  return `<div class="option-import">
    <button class="btn-ghost small" type="button" data-action="toggle-option-import">${state.optionImportOpen ? 'hide csv import' : 'import csv'}</button>
    ${state.optionImportOpen ? `<div class="field">
      <label class="field-label" for="option-csv-text">paste csv</label>
      <textarea class="field-ta option-csv-ta" id="option-csv-text" placeholder="${CSV_HEADER},pending">${esc(state.optionImportText)}</textarea>
      <div class="media-help">Header <code>${CSV_HEADER}</code>. Optional column <code>pending</code>. Example: <code>2026-01-15,HIMS,put,-120.50,buy to close,true</code>. Dates are YYYY-MM-DD or MM/DD/YYYY. Type is covered call or put. Amount can be negative.</div>
    </div>
    <div class="option-import-actions">
      <button class="btn-ghost" type="button" data-action="choose-option-csv">upload csv</button>
      <input id="option-csv-file" type="file" accept=".csv,text/csv,text/plain" hidden>
      <button class="btn-ghost" type="button" data-action="preview-option-csv">preview</button>
      <button class="btn-primary" type="button" id="option-csv-save" data-action="save-option-csv" ${ready ? '' : 'disabled'}>${ready ? `save ${preview?.rows.length} rows` : 'save all rows'}</button>
    </div>
    ${preview ? `<div class="option-csv-summary">${preview.rows.length} valid ${preview.rows.length === 1 ? 'row' : 'rows'}${errorRows ? `, ${errorRows} ${errorRows === 1 ? 'error' : 'errors'}` : ''}</div>
      ${preview.errors.map(error => `<div class="option-csv-error">Line ${error.line}: ${esc(error.message)}</div>`).join('')}
      ${preview.rows.length ? `<div class="option-csv-table-wrap"><table class="option-csv-table"><thead><tr><th>date</th><th>symbol</th><th>type</th><th>amount</th><th>notes</th><th>pending</th></tr></thead><tbody>
        ${preview.rows.map(row => `<tr><td>${esc(row.date)}</td><td>${esc(row.symbol)}</td><td>${esc(optionTypeLabel(row.optionType))}</td><td>${formatOptionAmount(row.amount)}</td><td class="notes">${esc(row.notes || '—')}</td><td>${row.pending ? 'Pending' : '—'}</td></tr>`).join('')}
      </tbody></table></div>` : ''}` : ''}
    ` : ''}
  </div>`;
}

function renderTxnRow(state: AppState, txn: Transaction): string {
  if (financeKindOf(txn) === 'option') return renderOptionRow(state, txn);
  const isOut = txn.type === 'out';
  const meta = [
    fmtDate(txn.date),
    txn.symbol ? txn.symbol.toUpperCase() : '',
    txn.optionType ? optionTypeLabel(txn.optionType) : '',
    txn.store ? stores[txn.store] : '',
    txn.cat || '',
    txn.note || ''
  ].filter(Boolean).join(' · ');
  return `<div class="txn" id="txn-${esc(txn.id)}">
    <div class="txn-icon ${isOut ? 'out' : ''}">${isOut ? '↑' : '↓'}</div>
    <div class="txn-info"><div class="txn-name">${esc(txn.name)}</div><div class="txn-meta">${esc(meta || '—')}</div></div>
    <div class="txn-amount ${isOut ? 'neg' : 'pos'}">${isOut ? '−' : '+'}${currency(Math.abs(Number(txn.amount) || 0))}</div>
    <button class="txn-del" type="button" data-action="delete-txn" data-id="${esc(txn.id)}">×</button>
  </div>`;
}

function renderOptionRow(state: AppState, txn: Transaction): string {
  if (state.editingTxnId === txn.id) return renderOptionEditor(txn, state.optionDraft || draftFromOption(txn));
  const amount = Number(txn.amount) || 0;
  const negative = amount < 0;
  const meta = [formatTradeDateLabel(txn), txn.symbol ? txn.symbol.toUpperCase() : '', txn.optionType ? optionTypeLabel(txn.optionType) : '', txn.note || ''].filter(Boolean).join(' · ');
  return `<div class="txn" id="txn-${esc(txn.id)}">
    <div class="txn-icon ${negative ? 'out' : ''}">${negative ? '↑' : '↓'}</div>
    <div class="txn-info"><div class="txn-name-row"><div class="txn-name">${esc(txn.name)}</div>${txn.pending ? '<span class="txn-badge">Pending</span>' : ''}</div><div class="txn-meta">${esc(meta || '—')}</div></div>
    <div class="txn-amount ${negative ? 'neg' : 'pos'}">${formatOptionAmount(amount)}</div>
    <div class="txn-actions">
      <button class="txn-edit" type="button" data-action="edit-txn" data-id="${esc(txn.id)}">edit</button>
      <button class="txn-del" type="button" data-action="delete-txn" data-id="${esc(txn.id)}">delete</button>
    </div>
  </div>`;
}

function renderOptionEditor(txn: Transaction, draft: OptionDraft): string {
  return `<div class="txn txn-editing" id="txn-${esc(txn.id)}">
    <div class="section-title">edit ${esc(txn.name)}</div>
    ${renderTradeDateFields('edit-tdate', draft.tradeDate)}
    <div class="field-row">
      <div class="field"><label class="field-label" for="edit-tsymbol">symbol</label><input class="field-input" id="edit-tsymbol" value="${esc(draft.symbol)}" placeholder="AAPL / TSLA / SPY" autocomplete="off"></div>
      <div class="field"><label class="field-label" for="edit-toption">type</label><select class="field-sel" id="edit-toption"><option value="covered_call" ${draft.optionType === 'covered_call' ? 'selected' : ''}>covered call</option><option value="put" ${draft.optionType === 'put' ? 'selected' : ''}>put</option></select></div>
    </div>
    <div class="field"><label class="field-label" for="edit-tamt">amount ($)</label><input class="field-input" id="edit-tamt" type="number" step="0.01" inputmode="decimal" value="${esc(draft.amount)}" placeholder="125.00 or -40.50"></div>
    <div class="field"><label class="field-label" for="edit-tnote">notes (optional)</label><input class="field-input" id="edit-tnote" value="${esc(draft.note)}"></div>
    <label class="check-label" for="edit-tpending"><input id="edit-tpending" type="checkbox" ${draft.pending ? 'checked' : ''}> Pending</label>
    <div class="txn-edit-actions">
      <button class="btn-primary" type="button" data-action="save-txn-edit">save</button>
      <button class="btn-ghost" type="button" data-action="cancel-txn-edit">cancel</button>
      <button class="btn-ghost" type="button" data-action="delete-txn" data-id="${esc(txn.id)}">delete</button>
    </div>
  </div>`;
}

function renderTradeDateFields(id: string, value: string): string {
  return `<div class="field">
    <label class="field-label" for="${id}">trade date</label>
    <div class="trade-date-inputs">
      <input class="field-input" id="${id}-pick" type="date" value="${esc(value)}" aria-label="trade date picker">
      <input class="field-input" id="${id}" type="text" value="${esc(value)}" placeholder="YYYY-MM-DD or MM/DD/YYYY" autocomplete="off" inputmode="text">
    </div>
    <div class="media-help">Type YYYY-MM-DD or MM/DD/YYYY. The picker above fills the same date.</div>
  </div>`;
}

export function renderTxnModal(kind: FinanceKind): string {
  const today = todayTradeDate();
  return `<div class="modal-backdrop" id="modal-txn">
    <div class="modal finance-modal"><button class="modal-close" data-action="close-modal" data-modal="modal-txn">×</button>
      <div class="modal-title">${modalTitle(kind)}</div>
      <div class="field"><label class="field-label">finance section</label><div class="chips" id="m-tkind">
        ${kindChip(kind, 'option', 'options')}
        ${kindChip(kind, 'spending', 'spending')}
        ${kindChip(kind, 'subway_cash', 'Subway cash')}
        ${kindChip(kind, 'subway_expense', 'Subway expense')}
      </div></div>
      ${renderKindFields(kind, today)}
      <div class="field"><label class="field-label" for="m-tamt">amount ($)</label><input class="field-input" id="m-tamt" type="number" step="0.01" inputmode="decimal" placeholder="${kind === 'option' ? '125.00 or -40.50' : '0.00'}">${kind === 'option' ? '<div class="media-help">Negative amounts are buy-to-close trades and show as -$X.XX.</div>' : ''}</div>
      <div class="field"><label class="field-label" for="m-tnote">notes (optional)</label><input class="field-input" id="m-tnote"></div>
      ${kind === 'option' ? '<label class="check-label" for="m-tpending"><input id="m-tpending" type="checkbox"> Pending</label>' : ''}
      <button class="btn-primary" id="m-tsave" data-action="save-txn">save</button>
    </div>
  </div>`;
}

function kindChip(active: FinanceKind, kind: FinanceKind, label: string): string {
  return `<button class="chip ${active === kind ? 'sel' : ''}" data-action="select-txn-kind" data-kind="${kind}">${label}</button>`;
}

function modalTitle(kind: FinanceKind): string {
  if (kind === 'option') return 'new covered call / put';
  if (kind === 'spending') return 'new spending entry';
  if (kind === 'subway_cash') return 'new Subway cash collection';
  if (kind === 'subway_expense') return 'new Subway expense';
  return 'new finance entry';
}

function renderKindFields(kind: FinanceKind, today: string): string {
  if (kind === 'option') {
    return `${renderTradeDateFields('m-tdate', today)}
    <div class="field-row">
      <div class="field"><label class="field-label" for="m-tsymbol">symbol</label><input class="field-input" id="m-tsymbol" placeholder="AAPL / TSLA / SPY" autocomplete="off"></div>
      <div class="field"><label class="field-label" for="m-toption">type</label><select class="field-sel" id="m-toption"><option value="covered_call">covered call</option><option value="put">put</option></select></div>
    </div>`;
  }
  if (kind === 'subway_cash' || kind === 'subway_expense') {
    return `<div class="field-row">
      <div class="field"><label class="field-label">store</label><select class="field-sel" id="m-tstore"><option value="walmart">Walmart</option><option value="maple_grove">Maple Grove</option><option value="brooklyn_park">Brooklyn Park</option></select></div>
      <div class="field"><label class="field-label">${kind === 'subway_cash' ? 'cash type' : 'expense for'}</label><input class="field-input" id="m-tname" placeholder="${kind === 'subway_cash' ? 'weekly cash collection' : 'supplies / repair / shortage'}"></div>
    </div>`;
  }
  return `<div class="field"><label class="field-label">what did you spend on?</label><input class="field-input" id="m-tname" placeholder="food, rent, gas, bills..."></div>
    <div class="field"><label class="field-label">category</label><input class="field-input" id="m-tcat" placeholder="food, rent, gas"></div>`;
}
