import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { fetchPrices } from '../lib/crypto';
import { coinIds, PRICE_FRESH_MS, portfolioSummary, recordDay, vsCurrency, withPrices } from '../lib/portfolio';
import { netWorth, recordMonth } from '../lib/networth';
import { useStore } from '../store';

/** Fetches live crypto prices for the coins you hold, in your currency. */
export function useCryptoPrices() {
  const { state, updatePortfolio } = useStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const ids = coinIds(state.portfolio);
  const vs = vsCurrency(state.settings.currency);
  const key = ids.join(',') + '|' + vs;

  const refresh = useCallback(
    async (force = false) => {
      if (busy.current || !ids.length) return;
      const now = new Date().getTime();
      const fresh = ids.every((id) => {
        const p = state.portfolio.prices[id];
        return p && p.vs === vs && now - p.at < PRICE_FRESH_MS / 3;
      });
      if (fresh && !force) return;
      busy.current = true;
      setLoading(true);
      try {
        const prices = await fetchPrices(ids, vs);
        updatePortfolio((p) => withPrices(p, prices));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not reach prices.');
      } finally {
        busy.current = false;
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, state.portfolio.prices, updatePortfolio],
  );
  return { refresh, loading, error };
}

/** Keeps prices current while the app is open and records one portfolio value a day for the chart. */
export function PriceBridge() {
  const { state, updatePortfolio, updateTools } = useStore();
  const { refresh } = useCryptoPrices();
  const ids = coinIds(state.portfolio).join(',');
  const currency = state.settings.currency;

  useEffect(() => {
    refresh();
    const timer = setInterval(() => refresh(), PRICE_FRESH_MS / 3);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, currency]);

  const summary = portfolioSummary(state);
  const total = summary.missing.length ? null : summary.total;
  useEffect(() => {
    if (total === null) return;
    updatePortfolio((p) => recordDay(p, total));
  }, [total, updatePortfolio]);

  // One net worth value a month for the trend, once live prices are in.
  const nw = netWorth(state);
  const net = nw.investmentsLoading || nw.empty ? null : nw.net;
  useEffect(() => {
    if (net === null) return;
    updateTools((t) => {
      const next = recordMonth(t.netWorthHistory, net);
      return next === t.netWorthHistory ? t : { ...t, netWorthHistory: next };
    });
  }, [net, updateTools]);
  return null;
}
