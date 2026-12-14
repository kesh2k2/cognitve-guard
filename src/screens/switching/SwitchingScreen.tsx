import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import LineIcon from '../../components/icons/LineIcon';
import MetricInfo from '../../components/analytics/MetricInfo';
import { useSwitchingAnalytics } from '../../hooks/useSwitchingAnalytics';
import type { RootStackParamList } from '../../navigation/types';
import { leadingApp } from '../../services/behaviour/switchingAnalytics';
import type { SwitchingPeriod } from '../../services/behaviour/switchingAnalytics';
import { usePermissions } from '../../services/permissions/PermissionProvider';
import {
  readUsageMetadata,
  usagePermissionError,
} from '../../services/usage/usageMetadata';
import type { UsageAppMetadata } from '../../services/usage/usageMetadata';
import UsageAccessGate from '../usage/UsageAccessGate';
import { HeaderLeaves } from '../dashboard/components/DashboardArt';
import { DashboardPanel } from '../dashboard/components/DashboardPanel';
import { dashboardColors as c } from '../dashboard/dashboardTheme';
import {
  AppConnectionMap,
  NodeDetails,
  PairDetails,
  PairRankings,
  SwitchingOverview,
  pairPage,
} from './SwitchingVisuals';
import type { Selection } from './SwitchingVisuals';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';
import { MotionEntrance, useGentleLayout } from '../../components/motion';

const periods = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
] as const;

export default function SwitchingScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'AppSwitchingPatterns'>) {
  const styles = useThemedStyles(stylesBase);
  const ui = useUiTheme();
  const transition = useGentleLayout();
  const [period, setPeriod] = useState<SwitchingPeriod>(
    route.params?.period ?? 'today',
  );
  const [selection, setSelection] = useState<Selection>(null);
  const [page, setPage] = useState(0);
  const [nodePage, setNodePage] = useState(0);
  const [metadata, setMetadata] = useState<
    ReadonlyMap<string, UsageAppMetadata>
  >(new Map());
  const [metadataBlocked, setMetadataBlocked] = useState<number | null>(null);
  const { refreshPermissions, usageAccessRevision } = usePermissions();
  const { data, loading, blocked, error, refresh } =
    useSwitchingAnalytics(period);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const detailsY = useRef<number | null>(null);
  const jump = useRef(false);
  const pair =
    selection?.kind === 'pair'
      ? data?.pairs.find(item => item.id === selection.id)
      : undefined;
  const node =
    selection?.kind === 'app'
      ? data?.nodes.find(item => item.id === selection.id)
      : undefined;
  const valid = pair || node ? selection : null;
  useEffect(() => {
    if (data && selection && !valid) setSelection(null);
  }, [data, selection, valid]);
  const packages = useMemo(() => {
    if (!data) return '';
    const visiblePairs = pairPage(data.pairs, page).pairs;
    const connected = node ? pairPage(node.pairs, nodePage).pairs : [];
    const leaders = node
      ? [leadingApp(node.origins), leadingApp(node.destinations)].filter(
          (id): id is string => id !== undefined,
        )
      : [];
    return JSON.stringify([
      ...new Set([
        ...data.nodes.slice(0, 6).map(item => item.id),
        ...leaders,
        ...(node
          ? [...node.origins.keys(), ...node.destinations.keys()].filter(id =>
              connected.some(item => item.a === id || item.b === id),
            )
          : []),
        ...[data.pairs[0], pair, ...visiblePairs].flatMap(item =>
          item ? [item.a, item.b] : [],
        ),
      ]),
    ]);
  }, [data, node, nodePage, pair, page]);
  useEffect(() => {
    let active = true;
    if (!packages) {
      setMetadata(new Map());
      return;
    }
    readUsageMetadata(JSON.parse(packages) as string[])
      .then(result => {
        if (active) setMetadata(result);
      })
      .catch(failure => {
        if (active && usagePermissionError(failure)) {
          setMetadataBlocked(usageAccessRevision);
          setMetadata(new Map());
          refreshPermissions();
        }
      });
    return () => {
      active = false;
    };
  }, [packages, refreshPermissions, usageAccessRevision]);
  const identify = useCallback(
    (id: string) => ({
      name: metadata.get(id)?.appName ?? data?.names.get(id) ?? id,
      iconUri: metadata.get(id)?.appIcon ?? null,
    }),
    [data, metadata],
  );

  const openRankedPair = (id: string) => {
    transition();
    jump.current = true;
    if (valid?.kind === 'pair' && detailsY.current !== null) {
      scroll.current?.scrollTo({ y: detailsY.current, animated: false });
      jump.current = false;
    }
    setSelection({ kind: 'pair', id });
  };
  const choose = (next: Selection) => {
    transition();
    setNodePage(0);
    setSelection(next);
  };
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <HeaderLeaves />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={navigation.goBack}
          style={styles.iconButton}
        >
          <View style={styles.back}>
            <LineIcon name="arrow" color={ui.primary} />
          </View>
        </Pressable>
        <View style={styles.headingCopy}>
          <Text style={styles.brand}>CognitiveGuard</Text>
          <Text accessibilityRole="header" style={styles.title}>
            App Switching Patterns
          </Text>
          <Text style={styles.copy}>
            Discover how you move between your apps.
          </Text>
        </View>
        <MetricInfo metric="switching" />
      </View>
      <UsageAccessGate
        blocked={blocked || metadataBlocked === usageAccessRevision}
      >
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={loading && !!data}
              onRefresh={refresh}
              tintColor={ui.paint(c.emerald, 'accent')}
              colors={[ui.paint(c.emerald, 'accent')]}
            />
          }
        >
          <DashboardPanel>
            <View style={styles.periods}>
              {periods.map(({ id, label }) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={`Switching period ${label}`}
                  accessibilityState={{ selected: period === id }}
                  style={[styles.period, period === id && styles.selected]}
                  onPress={() => {
                    if (id !== period) {
                      setPeriod(id);
                      setPage(0);
                    }
                  }}
                >
                  <Text style={styles.periodText}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </DashboardPanel>
          {error && (
            <DashboardPanel>
              <Text accessibilityRole="alert" style={styles.copy}>
                {error}
              </Text>
              {data && (
                <Text style={styles.copy}>
                  Showing the last available reading.
                </Text>
              )}
              <Pressable
                accessibilityRole="button"
                style={styles.retry}
                onPress={refresh}
              >
                <Text style={styles.periodText}>Try again</Text>
              </Pressable>
            </DashboardPanel>
          )}
          {loading && !data && (
            <ActivityIndicator
              accessibilityLabel="Loading switching records"
              color={ui.paint(c.emerald, 'graphic')}
            />
          )}
          {data && (
            <>
              <SwitchingOverview data={data} identify={identify} />
              <AppConnectionMap
                data={data}
                identify={identify}
                selection={valid}
                onSelect={choose}
              />
              {node && (
                <NodeDetails
                  key={node.id}
                  node={node}
                  identify={identify}
                  page={nodePage}
                  onPage={setNodePage}
                  onPair={item => choose({ kind: 'pair', id: item.id })}
                />
              )}
              {pair && (
                <View
                  onLayout={event => {
                    detailsY.current = event.nativeEvent.layout.y;
                    if (jump.current) {
                      scroll.current?.scrollTo({
                        y: detailsY.current,
                        animated: false,
                      });
                      jump.current = false;
                    }
                  }}
                >
                  <MotionEntrance revision={pair.id} distance={3}>
                    <PairDetails
                      key={`${period}:${pair.id}`}
                      data={data}
                      pair={pair}
                      identify={identify}
                    />
                  </MotionEntrance>
                </View>
              )}
              <PairRankings
                ranked={data.pairs}
                page={page}
                onPage={setPage}
                identify={identify}
                selected={pair?.id}
                onSelect={item => openRankedPair(item.id)}
              />
            </>
          )}
        </ScrollView>
      </UsageAccessGate>
    </SafeAreaView>
  );
}

const stylesBase = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  back: { transform: [{ rotate: '180deg' }] },
  headingCopy: { flex: 1, gap: 2 },
  brand: { color: c.emerald, fontSize: 12, fontWeight: '700' },
  title: { color: c.ink, fontSize: 22, fontWeight: '700' },
  copy: { color: c.secondary, fontSize: 12, lineHeight: 18 },
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 680,
    padding: 13,
    gap: 10,
    paddingBottom: 24,
  },
  periods: { flexDirection: 'row', gap: 6 },
  period: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
    backgroundColor: '#EFF6F1',
  },
  selected: { backgroundColor: '#CFEADB' },
  periodText: { color: c.darkGreen, fontWeight: '700' },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
