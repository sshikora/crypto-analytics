import React, { useMemo, useState } from 'react';
import type { CoveredCoin, Holding } from '../types/holdings';
import { CsvImport, MAX_HOLDINGS, parseHoldingsCsv, parseQuantity } from './holdingsCsv';

interface Row {
  coinId: string;
  quantity: string;
}

interface HoldingsEditorProps {
  coins: CoveredCoin[];
  saved: Holding[];
  saving: boolean;
  error?: string;
  onSave: (holdings: Holding[]) => void;
  onDelete: () => void;
}

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
const quantityText = (q: number) => q.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 12 });
const toRows = (holdings: Holding[]) => holdings.map(h => ({ coinId: h.coinId, quantity: quantityText(h.quantity) }));
const sameRows = (a: Row[], b: Row[]) =>
  a.length === b.length && a.every((r, i) => r.coinId === b[i].coinId && parseQuantity(r.quantity) === parseQuantity(b[i].quantity));

const CsvPreview: React.FC<{
  result: CsvImport;
  coins: Map<string, CoveredCoin>;
  canAdd: boolean;
  onUse: (mode: 'replace' | 'add') => void;
}> = ({ result, coins, canAdd, onUse }) => {
  const problems = result.lines.filter(l => l.error).length;
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto max-h-64 overflow-y-auto border rounded">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 sticky top-0">
            <tr className="text-left text-xs text-gray-500">
              <th className="py-1.5 px-2 font-medium">Line</th>
              <th className="py-1.5 px-2 font-medium">Read as</th>
            </tr>
          </thead>
          <tbody>
            {result.lines.map(l => (
              <tr key={l.line} className="border-t border-gray-100">
                <td className="py-1 px-2 text-gray-500 tabular-nums align-top">{l.line}</td>
                <td className={`py-1 px-2 ${l.error ? 'text-red-600' : 'text-gray-800'}`}>
                  {l.error ?? `${coins.get(l.coin!.coinId)!.name} (${l.coin!.symbol}): ${quantityText(l.quantity!)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-gray-600">
        {result.holdings.length} {result.holdings.length === 1 ? 'coin' : 'coins'} read
        {problems > 0 && `; ${problems} ${problems === 1 ? 'line' : 'lines'} skipped`}. Nothing is saved until you press
        Save.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={result.holdings.length === 0} onClick={() => onUse('replace')}>
          Replace my list with these
        </button>
        {canAdd && (
          <button type="button" className="btn btn-secondary" disabled={result.holdings.length === 0} onClick={() => onUse('add')}>
            Add these to my list
          </button>
        )}
      </div>
    </div>
  );
};

export const HoldingsEditor: React.FC<HoldingsEditorProps> = ({ coins, saved, saving, error, onSave, onDelete }) => {
  const byId = useMemo(() => new Map(coins.map(c => [c.coinId, c])), [coins]);
  const savedRows = useMemo(() => toRows(saved), [saved]);
  const [rows, setRows] = useState<Row[]>(savedRows);
  const [importing, setImporting] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const csv = useMemo(() => (csvText.trim() ? parseHoldingsCsv(csvText, coins) : null), [csvText, coins]);
  const held = new Set(rows.map(r => r.coinId));
  const available = coins.filter(c => !held.has(c.coinId));
  const quantities = rows.map(r => parseQuantity(r.quantity));
  const invalid = quantities.some(q => q === null);
  const tooMany = rows.length > MAX_HOLDINGS;
  const changed = !sameRows(rows, savedRows);

  const setQuantity = (coinId: string, quantity: string) =>
    setRows(current => current.map(r => (r.coinId === coinId ? { ...r, quantity } : r)));

  const applyCsv = (mode: 'replace' | 'add') => {
    if (!csv) return;
    const next = mode === 'replace' ? [] : rows.map(r => ({ ...r }));
    for (const h of csv.holdings) {
      const existing = next.find(r => r.coinId === h.coinId);
      const current = existing ? parseQuantity(existing.quantity) : null;
      if (existing) existing.quantity = quantityText((current ?? 0) + h.quantity);
      else next.push({ coinId: h.coinId, quantity: quantityText(h.quantity) });
    }
    setRows(next);
    setCsvText('');
    setImporting(false);
  };

  const readFile = async (file: File | undefined) => {
    if (file) setCsvText(await file.text());
  };

  return (
    <div className="space-y-4">
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-gray-500">
                <th className="py-2 pr-3 font-medium">Coin</th>
                <th className="py-2 pr-3 font-medium">Quantity</th>
                <th className="py-2 pr-3 font-medium text-right">At today&apos;s price</th>
                <th className="py-2 font-medium">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => {
                const coin = byId.get(row.coinId);
                const quantity = quantities[i];
                const label = coin ? `${coin.name} (${coin.symbol})` : row.coinId;
                return (
                  <tr key={row.coinId} className="border-b border-gray-100">
                    <td className="py-1.5 pr-3">
                      <span className="font-medium text-gray-900">{coin?.symbol ?? row.coinId}</span>
                      <span className="hidden sm:inline text-gray-500"> {coin?.name}</span>
                    </td>
                    <td className="py-1.5 pr-3">
                      <input
                        type="text"
                        inputMode="decimal"
                        aria-label={`Quantity of ${label}`}
                        aria-invalid={quantity === null}
                        value={row.quantity}
                        onChange={e => setQuantity(row.coinId, e.target.value)}
                        className={`w-32 sm:w-40 rounded border px-2 py-1 tabular-nums ${quantity === null ? 'border-red-400' : 'border-gray-300'}`}
                      />
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-gray-700">
                      {quantity !== null && coin?.price != null ? money.format(quantity * coin.price) : '—'}
                    </td>
                    <td className="py-1.5 text-right">
                      <button
                        type="button"
                        aria-label={`Remove ${label}`}
                        className="text-gray-400 hover:text-red-600 px-2"
                        onClick={() => setRows(current => current.filter(r => r.coinId !== row.coinId))}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label className="sr-only" htmlFor="add-coin">
          Add a coin
        </label>
        <select
          id="add-coin"
          value=""
          disabled={rows.length >= MAX_HOLDINGS}
          onChange={e => e.target.value && setRows(current => [...current, { coinId: e.target.value, quantity: '' }])}
          className="rounded border border-gray-300 px-2 py-1.5 text-sm max-w-full"
        >
          <option value="">{rows.length >= MAX_HOLDINGS ? `Up to ${MAX_HOLDINGS} coins` : 'Add a coin…'}</option>
          {available.map(c => (
            <option key={c.coinId} value={c.coinId}>
              {c.symbol} — {c.name}
            </option>
          ))}
        </select>
        <button type="button" className="text-sm font-medium text-primary-600 hover:text-primary-700" onClick={() => setImporting(v => !v)}>
          {importing ? 'Close import' : 'Import from CSV'}
        </button>
      </div>

      {importing && (
        <div className="rounded-lg bg-gray-50 p-4 space-y-3">
          <p className="text-sm text-gray-700">
            Paste or choose a file with one coin per line: its symbol, id or name, then the quantity, such as{' '}
            <code className="bg-white px-1 rounded">BTC,0.5</code>. A header line is fine, and lines for the same coin are
            added together.
          </p>
          <textarea
            aria-label="CSV to import"
            rows={5}
            value={csvText}
            onChange={e => setCsvText(e.target.value)}
            placeholder={'symbol,quantity\nBTC,0.5\nETH,8'}
            className="w-full rounded border border-gray-300 p-2 font-mono text-sm"
          />
          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            aria-label="CSV file to import"
            onChange={e => readFile(e.target.files?.[0])}
            className="text-sm"
          />
          {csv && <CsvPreview result={csv} coins={byId} canAdd={rows.length > 0} onUse={applyCsv} />}
        </div>
      )}

      {(invalid || tooMany || error) && (
        <p role="alert" className="text-sm text-red-600">
          {error ?? (tooMany ? `A portfolio can hold up to ${MAX_HOLDINGS} coins.` : 'Each quantity must be a positive number.')}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t pt-4">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!changed || invalid || tooMany || saving}
          onClick={() => onSave(rows.map((r, i) => ({ coinId: r.coinId, quantity: quantities[i]! })))}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {changed && (
          <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => setRows(savedRows)}>
            Undo changes
          </button>
        )}
        {saved.length > 0 &&
          (confirmDelete ? (
            <span className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
              Delete your saved holdings?
              <button
                type="button"
                className="font-medium text-red-600 hover:text-red-700"
                onClick={() => {
                  setConfirmDelete(false);
                  onDelete();
                }}
              >
                Delete
              </button>
              <button type="button" className="font-medium text-gray-600" onClick={() => setConfirmDelete(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button type="button" className="ml-auto text-sm text-gray-500 hover:text-red-600" onClick={() => setConfirmDelete(true)}>
              Delete my holdings
            </button>
          ))}
      </div>
    </div>
  );
};
