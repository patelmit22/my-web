import type { FinanceKind, Transaction, UserRole } from '../types/models';

export type OptionSide = 'covered_call' | 'put';

export interface OptionDraft {
  tradeDate: string;
  symbol: string;
  optionType: OptionSide;
  amount: string;
  note: string;
  pending: boolean;
}

export interface OptionCsvRow {
  line: number;
  date: string;
  symbol: string;
  optionType: OptionSide;
  amount: number;
  notes: string;
  pending: boolean;
}

export interface OptionCsvPreview {
  rows: OptionCsvRow[];
  errors: Array<{ line: number; message: string }>;
}

export interface ParsedOptionEntry {
  tradeDate: string;
  symbol: string;
  optionType: OptionSide;
  amount: number;
  note: string;
  pending: boolean;
}

const HEADER_ALIASES: Record<string, string> = {
  date: 'date',
  'trade date': 'date',
  symbol: 'symbol',
  ticker: 'symbol',
  type: 'type',
  'option type': 'type',
  amount: 'amount',
  premium: 'amount',
  notes: 'notes',
  note: 'notes',
  pending: 'pending'
};

export function todayTradeDate(now = new Date()): string {
  return calendarKey(now);
}

export function parseTradeDate(value: string): string | null {
  const text = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (iso) return validCalendarDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (us) return validCalendarDate(Number(us[3]), Number(us[1]), Number(us[2]));
  return null;
}

export function parseOptionType(value: string): OptionSide | null {
  const text = value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (text === 'covered call') return 'covered_call';
  if (text === 'put' || text === 'puts') return 'put';
  return null;
}

export function optionTypeLabel(optionType: OptionSide): string {
  return optionType === 'put' ? 'put' : 'covered call';
}

export function optionEntryName(symbol: string, optionType: OptionSide): string {
  return `${symbol.toUpperCase()} ${optionTypeLabel(optionType)}`;
}

export function parseOptionAmount(value: string): number | null {
  const cleaned = value.trim().replace(/[$,\s]/g, '');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(cleaned)) return null;
  const amount = Number(cleaned);
  if (!Number.isFinite(amount)) return null;
  const rounded = Math.round(amount * 100) / 100;
  if (rounded === 0) return null;
  return rounded;
}

export function formatOptionAmount(amount: number): string {
  const value = Number(amount);
  const safe = Number.isFinite(value) ? value : 0;
  return `${safe < 0 ? '-' : '+'}$${Math.abs(safe).toFixed(2)}`;
}

export function financeKindOf(txn: Pick<Transaction, 'kind' | 'type'>): FinanceKind {
  return txn.kind || (txn.type === 'out' ? 'spending' : 'general');
}

export function cashEffect(txn: Pick<Transaction, 'kind' | 'type' | 'amount'>): number {
  const amount = Number(txn.amount);
  if (!Number.isFinite(amount)) return 0;
  if (financeKindOf(txn) === 'option') return amount;
  return txn.type === 'in' ? amount : -amount;
}

export function tradeDateKeyOf(txn: { tradeDate?: string; date?: string }): string {
  if (txn.tradeDate) {
    const parsed = parseTradeDate(txn.tradeDate);
    if (parsed) return parsed;
  }
  if (!txn.date) return '';
  const stamp = new Date(txn.date);
  if (Number.isNaN(stamp.getTime())) return '';
  return calendarKey(stamp);
}

export function formatTradeDateLabel(txn: { tradeDate?: string; date?: string }): string {
  const key = tradeDateKeyOf(txn);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '—';
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function isInCalendarMonth(txn: { tradeDate?: string; date?: string }, year: number, monthIndex: number): boolean {
  const key = tradeDateKeyOf(txn);
  if (!key) return false;
  const [keyYear, keyMonth] = key.split('-').map(Number);
  return keyYear === year && keyMonth - 1 === monthIndex;
}

export function compareTxnsByTradeDateDesc(a: { tradeDate?: string; date: string }, b: { tradeDate?: string; date: string }): number {
  const aKey = tradeDateKeyOf(a);
  const bKey = tradeDateKeyOf(b);
  if (aKey !== bKey) return aKey < bKey ? 1 : -1;
  return stamp(b.date) - stamp(a.date);
}

export function readOptionDraft(input: {
  tradeDate: string;
  pickedDate?: string;
  symbol: string;
  optionType: string;
  amount: string;
  note: string;
  pending: boolean;
}): ParsedOptionEntry | { error: string } {
  const tradeDate = parseTradeDate(input.tradeDate) || parseTradeDate(input.pickedDate || '');
  if (!tradeDate) return { error: 'use a trade date like YYYY-MM-DD or MM/DD/YYYY' };
  const symbol = input.symbol.trim().toUpperCase().replace(/^\$/, '');
  if (!/^[A-Z0-9.]{1,12}$/.test(symbol)) return { error: 'add the stock symbol' };
  const optionType = parseOptionType(input.optionType);
  if (!optionType) return { error: 'choose covered call or put' };
  const amount = parseOptionAmount(input.amount);
  if (amount == null) return { error: 'add an amount, or a negative amount for buy-to-close' };
  return {
    tradeDate,
    symbol,
    optionType,
    amount,
    note: input.note.trim(),
    pending: input.pending
  };
}

export function draftFromOption(txn: Transaction): OptionDraft {
  const amount = Number(txn.amount);
  return {
    tradeDate: tradeDateKeyOf(txn),
    symbol: (txn.symbol || '').toUpperCase(),
    optionType: txn.optionType === 'put' ? 'put' : 'covered_call',
    amount: Number.isFinite(amount) ? String(amount) : '',
    note: txn.note || '',
    pending: Boolean(txn.pending)
  };
}

export function parseOptionCsv(text: string): OptionCsvPreview {
  const table = parseCsvRows(text);
  if (!table.length) {
    return { rows: [], errors: [{ line: 1, message: 'CSV is empty. Header: date,symbol,type,amount,notes' }] };
  }
  const headers = table[0].cells.map(headerName);
  const columns = new Map<string, number>();
  const errors: OptionCsvPreview['errors'] = [];
  headers.forEach((header, index) => {
    if (!header) return;
    if (columns.has(header)) {
      errors.push({ line: table[0].line, message: `duplicate ${header} column` });
      return;
    }
    columns.set(header, index);
  });
  for (const required of ['date', 'symbol', 'type', 'amount', 'notes']) {
    if (!columns.has(required)) {
      errors.push({ line: table[0].line, message: 'header must include date, symbol, type, amount, notes. Optional column: pending.' });
      return { rows: [], errors };
    }
  }
  const rows: OptionCsvRow[] = [];
  table.slice(1).forEach(record => {
    const cell = (name: string) => record.cells[columns.get(name) ?? -1] ?? '';
    const problems: string[] = [];
    const date = parseTradeDate(cell('date'));
    const symbol = cell('symbol').trim().toUpperCase().replace(/^\$/, '');
    const optionType = parseOptionType(cell('type'));
    const amount = parseOptionAmount(cell('amount'));
    const pending = columns.has('pending') ? parsePending(cell('pending')) : false;
    if (!date) problems.push('date must be YYYY-MM-DD or MM/DD/YYYY');
    if (!/^[A-Z0-9.]{1,12}$/.test(symbol)) problems.push('symbol is required');
    if (!optionType) problems.push('type must be covered call or put');
    if (amount == null) problems.push('amount must be a number like 85.00 or -40.50');
    if (pending == null) problems.push('pending must be true or false');
    if (problems.length || !date || !optionType || amount == null || pending == null) {
      errors.push({ line: record.line, message: problems.join('; ') });
      return;
    }
    rows.push({
      line: record.line,
      date,
      symbol,
      optionType,
      amount,
      notes: cell('notes').trim(),
      pending
    });
  });
  if (!rows.length && !errors.length) {
    errors.push({ line: table[0].line, message: 'no data rows to import' });
  }
  return { rows, errors };
}

export function optionTransactionsFromCsv(rows: OptionCsvRow[], by: UserRole, now = Date.now()): Transaction[] {
  const nonce = Math.random().toString(36).slice(2, 8);
  const savedAt = new Date(now).toISOString();
  return rows.map((row, index) => {
    const txn: Transaction = {
      id: `t_${now.toString(36)}_${nonce}_${index}`,
      type: 'in',
      kind: 'option',
      name: optionEntryName(row.symbol, row.optionType),
      amount: row.amount,
      note: row.notes,
      symbol: row.symbol,
      optionType: row.optionType,
      tradeDate: row.date,
      date: savedAt,
      by
    };
    if (row.pending) txn.pending = true;
    return txn;
  });
}

function calendarKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function validCalendarDate(year: number, month: number, day: number): string | null {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function stamp(value: string): number {
  const time = Date.parse(value);
  return Number.isNaN(time) ? 0 : time;
}

function headerName(value: string): string {
  const key = value.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return HEADER_ALIASES[key] || '';
}

function parsePending(value: string): boolean | null {
  const text = value.trim().toLowerCase();
  if (!text || text === 'false' || text === 'no' || text === 'n' || text === '0') return false;
  if (text === 'true' || text === 'yes' || text === 'y' || text === '1' || text === 'pending') return true;
  return null;
}

function parseCsvRows(text: string): Array<{ line: number; cells: string[] }> {
  const rows: Array<{ line: number; cells: string[] }> = [];
  let cells: string[] = [];
  let cell = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  const src = text.replace(/^\uFEFF/, '');
  const pushRow = () => {
    cells.push(cell);
    if (!cells.every(value => value.trim() === '')) rows.push({ line: rowLine, cells });
    cells = [];
    cell = '';
  };
  for (let index = 0; index < src.length; index += 1) {
    const ch = src[index];
    if (inQuotes) {
      if (ch === '"') {
        if (src[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
        if (ch === '\n') line += 1;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ',') {
      cells.push(cell);
      cell = '';
      continue;
    }
    if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[index + 1] === '\n') index += 1;
      pushRow();
      line += 1;
      rowLine = line;
      continue;
    }
    cell += ch;
  }
  if (cell.length || cells.length) pushRow();
  return rows;
}
