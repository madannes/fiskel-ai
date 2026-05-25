import { useEffect, useMemo, useState } from 'react';

type QuoteData = {
  symbol: string;
  name: string;
  description: string;
  expenseRatio: string | null;
  sharpeRatio: string | null;
  performance: Record<string, string | null>;
  closeDate: string;
  retrievedAt: number;
};

type SessionRecord = {
  createdAt: number;
  quotes: Record<string, QuoteData>;
};

type StorageData = {
  symbols: string[];
  sessions: Record<string, SessionRecord>;
};

const STORAGE_KEY = 'investment-analyzer-storage-v1';

const defaultStorage: StorageData = {
  symbols: [],
  sessions: {}
};

function loadStorage(): StorageData {
  if (typeof window === 'undefined') return defaultStorage;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultStorage;
    return JSON.parse(raw) as StorageData;
  } catch {
    return defaultStorage;
  }
}

function saveStorage(value: StorageData) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
}

function normalizeSymbol(symbol: string) {
  return symbol.trim().toUpperCase();
}

function prettyDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

function prettyTimestamp(value: number) {
  return new Date(value).toLocaleString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function formatPerf(value: string | null) {
  return value ?? '—';
}

export default function App() {
  const [symbolInput, setSymbolInput] = useState('');
  const [symbols, setSymbols] = useState<string[]>([]);
  const [sessions, setSessions] = useState<Record<string, SessionRecord>>({});
  const [selectedDate, setSelectedDate] = useState('');
  const [currentQuote, setCurrentQuote] = useState<QuoteData | null>(null);
  const [loading, setLoading] = useState(false);
  const [crumb, setCrumb] = useState<string | null>(null);
  const [crumbLoading, setCrumbLoading] = useState(false);
  const [crumbFetchedAt, setCrumbFetchedAt] = useState<number | null>(null);
  const [error, setError] = useState('');

  const fetchCrumb = async (): Promise<string> => {
    setCrumbLoading(true);
    setError('');

    try {
      const response = await fetch('/.netlify/functions/getCrumb');
      const payload = await response.json();
      if (!response.ok || !payload.crumb) {
        throw new Error(payload.error || 'Unable to load Yahoo Finance crumb.');
      }

      setCrumb(payload.crumb);
      setCrumbFetchedAt(Date.now());
      return payload.crumb;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected error while loading Yahoo Finance crumb.';
      setError(message);
      throw new Error(message);
    } finally {
      setCrumbLoading(false);
    }
  };

  const loadCrumb = async (): Promise<string> => {
    if (crumb) return crumb;
    return fetchCrumb();
  };

  useEffect(() => {
    loadCrumb().catch(() => {});
  }, []);

  const handleRefreshCrumb = async () => {
    try {
      await fetchCrumb();
    } catch {
      // Error state is already managed in fetchCrumb.
    }
  };

  useEffect(() => {
    const storage = loadStorage();
    setSymbols(storage.symbols);
    setSessions(storage.sessions);
    setSelectedDate(Object.keys(storage.sessions)[0] ?? '');
  }, []);

  useEffect(() => {
    saveStorage({ symbols, sessions });
  }, [symbols, sessions]);

  const sortedDates = useMemo(
    () => Object.keys(sessions).sort((a, b) => b.localeCompare(a)),
    [sessions]
  );

  const selectedSession = selectedDate ? sessions[selectedDate] : undefined;
  const selectedQuotes = useMemo(
    () => (selectedSession ? Object.values(selectedSession.quotes).sort((a, b) => a.symbol.localeCompare(b.symbol)) : []),
    [selectedSession]
  );

  const handleAddSymbol = () => {
    const symbol = normalizeSymbol(symbolInput);
    if (!symbol) return;
    if (!symbols.includes(symbol)) {
      setSymbols((prev) => [...prev, symbol]);
    }
    setSymbolInput('');
  };

  const handleFetchSymbol = async (symbol: string) => {
    setLoading(true);
    setError('');
    try {
      const currentCrumb = await loadCrumb();
      const response = await fetch(
        `/.netlify/functions/getQuote?symbol=${encodeURIComponent(symbol)}&crumb=${encodeURIComponent(currentCrumb)}`
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || 'Unable to fetch quote data');
      }

      const quote: QuoteData = {
        symbol: payload.symbol,
        name: payload.name,
        description: payload.description,
        expenseRatio: payload.expenseRatio,
        sharpeRatio: payload.sharpeRatio,
        performance: payload.performance,
        closeDate: payload.closeDate,
        retrievedAt: Date.now()
      };

      setCurrentQuote(quote);
      setSymbols((prev) => (prev.includes(symbol) ? prev : [...prev, symbol]));

      setSessions((prev) => {
        const next = { ...prev };
        const snapshot = next[quote.closeDate] ?? { createdAt: Date.now(), quotes: {} };
        snapshot.quotes = { ...snapshot.quotes, [symbol]: quote };
        next[quote.closeDate] = snapshot;
        return next;
      });
      setSelectedDate(quote.closeDate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectDate = (date: string) => {
    setSelectedDate(date);
    setCurrentQuote(undefined);
  };

  return (
    <div className="app-shell">
      <header>
        <div>
          <span className="brand">Investment Analyzer</span>
          <p>Fetch Yahoo Finance metrics, save by closing date, and reuse lists via local storage.</p>
        </div>
      </header>

      <main>
        <section className="panel">
          <h2>Symbol list</h2>
          <div className="form-row">
            <input
              value={symbolInput}
              onChange={(event) => setSymbolInput(event.target.value)}
              placeholder="Enter ticker like AAPL, SPY, VTI"
              onKeyDown={(event) => event.key === 'Enter' && handleAddSymbol()}
            />
            <button onClick={handleAddSymbol}>Add symbol</button>
          </div>

          <div className="crumb-row">
            <div>
              <strong>Yahoo crumb</strong>
              <p className="crumb-value">{crumb ?? 'Not loaded yet'}</p>
              {crumbFetchedAt ? <small>Updated {prettyTimestamp(crumbFetchedAt)}</small> : null}
            </div>
            <button onClick={handleRefreshCrumb} disabled={crumbLoading}>
              {crumbLoading ? 'Refreshing crumb…' : 'Refresh crumb'}
            </button>
          </div>

          <div className="symbol-grid">
            {symbols.length ? (
              symbols.map((symbol) => (
                <button key={symbol} className="symbol-card" onClick={() => handleFetchSymbol(symbol)}>
                  <span>{symbol}</span>
                  <small>Tap to refresh</small>
                </button>
              ))
            ) : (
              <div className="empty-state">Add symbols to fetch data from Yahoo Finance.</div>
            )}
          </div>

          <div className="status-row">
            <span>
              {loading
                ? 'Loading quote...'
                : crumbLoading
                ? 'Loading Yahoo Finance crumb...'
                : 'Ready to fetch data.'}
            </span>
            {error ? <span className="error">{error}</span> : null}
          </div>
        </section>

        <section className="panel">
          <h2>Snapshots by closing date</h2>
          <div className="date-list">
            {sortedDates.length ? (
              sortedDates.map((dateKey) => (
                <button
                  key={dateKey}
                  className={dateKey === selectedDate ? 'date-pill active' : 'date-pill'}
                  onClick={() => handleSelectDate(dateKey)}
                >
                  <span>{prettyDate(dateKey)}</span>
                  <small>{Object.keys(sessions[dateKey].quotes).length} quote(s)</small>
                </button>
              ))
            ) : (
              <div className="empty-state">No saved snapshots yet. Fetch a quote to begin.</div>
            )}
          </div>
        </section>

        <section className="panel large-panel">
          <h2>Snapshot details</h2>
          {selectedQuotes.length ? (
            <div className="quote-table">
              <div className="quote-table-header">
                <div>Symbol</div>
                <div>Name</div>
                <div>Expense</div>
                <div>Sharpe</div>
                <div>1Y perf</div>
                <div>3M perf</div>
              </div>
              {selectedQuotes.map((quote) => (
                <button
                  key={quote.symbol}
                  className="quote-row"
                  onClick={() => setCurrentQuote(quote)}
                >
                  <div>{quote.symbol}</div>
                  <div>{quote.name}</div>
                  <div>{quote.expenseRatio ?? '—'}</div>
                  <div>{quote.sharpeRatio ?? '—'}</div>
                  <div>{formatPerf(quote.performance['1y'])}</div>
                  <div>{formatPerf(quote.performance['3m'])}</div>
                </button>
              ))}
            </div>
          ) : (
            <div className="empty-state">Select a snapshot date or fetch a symbol to see stored metrics.</div>
          )}
        </section>

        {currentQuote ? (
          <section className="panel">
            <h2>{currentQuote.symbol} details</h2>
            <div className="detail-grid">
              <div>
                <strong>Name</strong>
                <p>{currentQuote.name}</p>
              </div>
              <div>
                <strong>Close date</strong>
                <p>{prettyDate(currentQuote.closeDate)}</p>
              </div>
              <div>
                <strong>Sharp ratio</strong>
                <p>{currentQuote.sharpeRatio ?? 'Not available'}</p>
              </div>
              <div>
                <strong>Expense ratio</strong>
                <p>{currentQuote.expenseRatio ?? 'Not available'}</p>
              </div>
              <div className="description-block">
                <strong>Description</strong>
                <p>{currentQuote.description || 'No description available.'}</p>
              </div>
            </div>
          </section>
        ) : null}
      </main>

      <footer>
        <p>Saved locally by closing date in browser storage. Works as a PWA on supported devices.</p>
      </footer>
    </div>
  );
}
