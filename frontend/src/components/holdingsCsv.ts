import type { CoveredCoin, Holding } from '../types/holdings';

export const MAX_HOLDINGS = 30;

export interface CsvLine {
  line: number;
  text: string;
  coin?: CoveredCoin;
  quantity?: number;
  error?: string;
}

export interface CsvImport {
  lines: CsvLine[];
  // Lines for the same coin are added together, as a broker export lists each lot
  holdings: Holding[];
}

function fields(text: string): string[] {
  const separator = text.includes('\t') ? '\t' : text.includes(';') ? ';' : ',';
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (ch === separator && !quoted) {
      out.push(field.trim());
      field = '';
    } else field += ch;
  }
  out.push(field.trim());
  return out;
}

// Commas are read as thousands separators only when that is unambiguous ("1,234.5", "1,234,567") and as a decimal
// comma otherwise ("0,25"); "1,500" could be either, so it is refused
export function parseQuantity(text: string): number | null {
  let cleaned = text.replace(/[\s_]/g, '');
  if (cleaned.includes(',')) {
    if (/^\d{1,3}(,\d{3})+\.\d+$/.test(cleaned) || /^\d{1,3}(,\d{3}){2,}$/.test(cleaned)) cleaned = cleaned.replace(/,/g, '');
    else if (/^\d+,\d+$/.test(cleaned) && !/^\d{1,3},\d{3}$/.test(cleaned)) cleaned = cleaned.replace(',', '.');
    else return null;
  }
  if (!/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) && value > 0 ? value : null;
}

// A symbol, CoinGecko id or name, ignoring case
export function findCoin(text: string, coins: CoveredCoin[]): CoveredCoin[] {
  const key = text.trim().toLowerCase();
  const byId = coins.filter(c => c.coinId === key);
  if (byId.length) return byId;
  const bySymbol = coins.filter(c => c.symbol.toLowerCase() === key);
  if (bySymbol.length) return bySymbol;
  return coins.filter(c => c.name.toLowerCase() === key);
}

export function parseHoldingsCsv(text: string, coins: CoveredCoin[]): CsvImport {
  const lines: CsvLine[] = [];
  const totals = new Map<string, number>();

  text.split(/\r?\n/).forEach((raw, i) => {
    const row = raw.trim();
    if (!row) return;
    const [name = '', amount = '', ...rest] = fields(row);
    const line: CsvLine = { line: i + 1, text: row };
    // A header line such as "symbol,quantity"
    if (i === 0 && findCoin(name, coins).length === 0 && parseQuantity(amount) === null) return;

    const matches = findCoin(name, coins);
    const quantity = parseQuantity(amount);
    if (rest.some(f => f !== '')) line.error = 'Expected two columns: symbol and quantity';
    else if (!name) line.error = 'No coin';
    else if (matches.length === 0) line.error = `${name} isn't one of the coins the risk models cover`;
    else if (matches.length > 1) line.error = `${name} matches ${matches.map(c => c.name).join(' and ')}; use the coin's id`;
    else if (quantity === null && /^\d{1,3},\d{3}$/.test(amount.trim()))
      line.error = `"${amount}" could mean ${amount.trim().replace(',', '')} or ${Number(amount.trim().replace(',', '.'))}; write it without the comma`;
    else if (quantity === null) line.error = `"${amount}" isn't a positive quantity`;
    else {
      line.coin = matches[0];
      line.quantity = quantity;
      totals.set(matches[0].coinId, (totals.get(matches[0].coinId) ?? 0) + quantity);
    }
    lines.push(line);
  });

  return { lines, holdings: [...totals].map(([coinId, quantity]) => ({ coinId, quantity })) };
}
