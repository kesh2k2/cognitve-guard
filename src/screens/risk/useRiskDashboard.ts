import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useIsFocused } from '@react-navigation/native';
import {
  createRiskInsightService,
  readRetrospectiveRiskScenario,
} from '../../services/risk/riskInsightService';
import { readRiskHistoryPage } from '../../services/risk/riskHistoryRepository';
import {
  clearRiskTarget,
  setRiskTarget,
} from '../../services/risk/riskTargetService';
import { analyseRiskHistory } from '../../services/risk/riskTrendService';
import type {
  CheckpointCursor,
  StoredCheckpoint,
} from '../../services/risk/riskHistoryTypes';
import type { RiskPeriod, RiskReason } from '../../services/risk/riskTypes';
import {
  getUsageClockKey,
  readUsageSnapshotRevision,
  subscribeUsageSnapshotInvalidation,
} from '../../services/usage/usageRangeService';

type InsightService = ReturnType<typeof createRiskInsightService>;
export type RiskView = Extract<
  Awaited<ReturnType<InsightService['refresh']>>,
  { status: 'available' }
>;
type ReadState = {
  key: string;
  data?: RiskView;
  reasons?: readonly RiskReason[];
};
type PageState = {
  key: string;
  cursor: CheckpointCursor | null;
  records: StoredCheckpoint[];
  error?: string;
};

export function useRiskDashboard(period: RiskPeriod) {
  const focused = useIsFocused();
  const historyRevision = useSyncExternalStore(
    subscribeUsageSnapshotInvalidation,
    readUsageSnapshotRevision,
  );
  const clock = getUsageClockKey();
  const [service] = useState(() =>
    createRiskInsightService({ period: 'week' }),
  );
  const [retry, refresh] = useState(0);
  const [state, setState] = useState<ReadState>();
  const [pages, setPages] = useState<PageState>();
  const [paging, setPaging] = useState<string>();
  const pendingPage = useRef<string | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [dateExpired, setDateExpired] = useState(false);
  const editPending = useRef(false);
  const generation = useRef(0);
  const advance = useCallback(() => ++generation.current, []);
  const key = `${period}:${historyRevision}:${clock}:${retry}`;
  const context = useRef(key);
  const currentFocus = useRef(focused);
  useEffect(() => {
    context.current = key;
    currentFocus.current = focused;
  }, [key, focused]);

  useEffect(() => {
    if (!focused) {
      setDateExpired(false);
      setState(undefined);
      setPages(undefined);
      return;
    }
    if (dateExpired) return;
    const now = new Date();
    const midnight = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
    );
    // Expire the visible assessment at rollover. The timer never starts an assessment.
    const expiry = setTimeout(() => {
      advance();
      service.invalidate();
      setDateExpired(true);
    }, midnight.getTime() - now.getTime());
    return () => clearTimeout(expiry);
  }, [advance, clock, dateExpired, focused, service]);

  useEffect(() => {
    if (!focused || editing || dateExpired) return;
    let active = true;
    const request = advance();
    service.setRequest({ period });
    const publish = (next: ReadState) => {
      if (
        !active ||
        request !== generation.current ||
        readUsageSnapshotRevision() !== historyRevision
      )
        return;
      if (getUsageClockKey() !== clock) {
        refresh(value => value + 1);
        return;
      }
      setState(next);
    };
    service
      .refresh()
      .then(result => {
        if (result.period !== period) {
          publish({ key, reasons: ['STALE_ASSESSMENT'] });
          return;
        }
        publish(
          result.status === 'available'
            ? { key, data: result }
            : { key, reasons: result.reasons },
        );
      })
      .catch(() => publish({ key, reasons: ['SOURCE_UNAVAILABLE'] }));
    return () => {
      active = false;
      advance();
      service.invalidate();
    };
  }, [
    advance,
    clock,
    dateExpired,
    editing,
    focused,
    historyRevision,
    key,
    period,
    service,
  ]);

  const scoped =
    state?.key === key && !editing && !dateExpired ? state : undefined;
  const data = scoped?.data;
  const extra = pages?.key === key ? pages : undefined;
  const cursor = extra ? extra.cursor : data?.historyPage.next;
  const history = useMemo(() => {
    if (!data?.checkpoint || !extra?.records.length)
      return data?.history ?? null;
    const records = new Map(
      data.history?.records.map(record => [record.id, record]),
    );
    for (const record of extra.records)
      if (!records.has(record.id)) records.set(record.id, record);
    return analyseRiskHistory(data.checkpoint, [...records.values()]);
  }, [data, extra]);

  async function loadHistory() {
    if (!cursor || period === 'today' || pendingPage.current === key) return;
    pendingPage.current = key;
    setPaging(key);
    const request = generation.current;
    try {
      const result = await readRiskHistoryPage(period, cursor);
      if (
        request !== generation.current ||
        !currentFocus.current ||
        context.current !== key ||
        getUsageClockKey() !== clock ||
        readUsageSnapshotRevision() !== historyRevision
      )
        return;
      if (
        result.status === 'stale' ||
        (result.status === 'unavailable' &&
          result.reasons.includes('PERMISSION_UNAVAILABLE'))
      ) {
        refresh(value => value + 1);
      } else if (result.status === 'available') {
        setPages({
          key,
          cursor: result.next,
          records: [...(extra?.records ?? []), ...result.records],
        });
      } else
        setPages({
          key,
          cursor,
          records: extra?.records ?? [],
          error: 'Could not read more local checkpoints.',
        });
    } finally {
      if (pendingPage.current === key) {
        pendingPage.current = undefined;
        setPaging(undefined);
      }
    }
  }

  async function saveTarget(durationMs: number | null) {
    if (editPending.current) return;
    editPending.current = true;
    setEditing(true);
    service.invalidate();
    advance();
    try {
      if (durationMs === null) await clearRiskTarget();
      else await setRiskTarget({ durationMs });
    } finally {
      setPages(undefined);
      setEditing(false);
      setDateExpired(false);
      refresh(value => value + 1);
      editPending.current = false;
    }
  }

  const cancel = () => {
    service.invalidate();
    advance();
    setDateExpired(false);
  };
  const refreshDashboard = () => {
    if (editPending.current) return;
    cancel();
    refresh(value => value + 1);
  };

  return {
    key,
    focused,
    data: focused ? data : undefined,
    reasons: dateExpired ? (['STALE_ASSESSMENT'] as const) : scoped?.reasons,
    loading: !scoped && !dateExpired,
    refreshing: !scoped && !!state && !dateExpired,
    history,
    cursor,
    paging: paging === key,
    pageError: extra?.error,
    loadHistory,
    refresh: refreshDashboard,
    cancel,
    saveTarget,
  };
}

export type RetrospectiveResult = Awaited<
  ReturnType<typeof readRetrospectiveRiskScenario>
>;
