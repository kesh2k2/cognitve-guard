import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LineIcon from '../../components/icons/LineIcon';
import type {
  SwitchingAnalytics,
  SwitchingPair,
} from '../../services/behaviour/switchingAnalytics';
import { useThemedStyles, useUiTheme } from '../../theme/ThemeProvider';
import {
  DashboardHeading,
  DashboardPanel,
} from '../dashboard/components/DashboardPanel';
import { dashboardColors as c } from '../dashboard/dashboardTheme';
import {
  appSearchIndex,
  connectionGraph,
  graphConnections,
  searchApps,
  sortConnections,
  type ConnectionFilter,
  type ConnectionSort,
} from './connectionGraph';
import {
  ConnectionCanvas,
  type CameraMemory,
  type FocusRequest,
} from './ConnectionCanvas';
import { createLayoutCache } from './graphLayout';
import {
  ConnectedAppIcon,
  NodeDetails,
  PageControls,
  PairDetails,
  PairHeading,
  pairPage,
  percent,
  type IdentifyApp,
  type Selection,
} from './SwitchingVisuals';

const filters: { id: ConnectionFilter; label: string; app?: boolean }[] = [
  { id: 'all', label: 'All Connections' },
  { id: 'quick', label: 'Quick Switches' },
  { id: 'app', label: 'Connections for App', app: true },
  { id: 'incoming', label: 'Incoming', app: true },
  { id: 'outgoing', label: 'Outgoing', app: true },
];
const sorts: { id: ConnectionSort; label: string }[] = [
  { id: 'total', label: 'Total Switches' },
  { id: 'quick', label: 'Quick Switches' },
  { id: 'name', label: 'App Name' },
];
const count = (value: number | null, one: string, many = `${one}s`) =>
  value === null
    ? `${many} unavailable`
    : `${value} ${value === 1 ? one : many}`;

function Chip({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const styles = useThemedStyles(base);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        selected && styles.selected,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
  );
}

export function AllConnectionsExplorer({
  data,
  identify,
  selection,
  onSelect,
  onGesture,
  onReveal,
}: {
  data: SwitchingAnalytics;
  identify: IdentifyApp;
  selection: Selection;
  onSelect: (next: Selection) => void;
  onGesture: (active: boolean) => void;
  onReveal: (y: number) => void;
}) {
  const styles = useThemedStyles(base);
  const ui = useUiTheme();
  const { width, height } = useWindowDimensions();
  const viewportHeight = Math.max(280, Math.round(height * 0.6));
  const graph = useMemo(() => connectionGraph(data), [data]);
  const [getLayout] = useState(createLayoutCache);
  const layout = useMemo(
    () => getLayout(graph, width >= 600),
    [graph, getLayout, width],
  );
  const memory = useRef<CameraMemory>({});
  const modalScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cardY = useRef(0);
  const viewportY = useRef(0);
  const [expanded, setExpanded] = useState(false);
  const [filtersOpen, openFilters] = useState(false);
  const [searchOpen, openSearch] = useState(false);
  const [query, setQuery] = useState('');
  const [searchPage, setSearchPage] = useState(0);
  const [filter, setFilter] = useState<ConnectionFilter>('all');
  const [minimumText, setMinimum] = useState('');
  const [sort, setSort] = useState<ConnectionSort>('total');
  const [page, setPage] = useState(0);
  const [nodePage, setNodePage] = useState(0);
  const [lastApp, setLastApp] = useState<string>();
  const [focus, setFocus] = useState<FocusRequest>();
  const [notice, setNotice] = useState('');
  const appId = selection?.kind === 'app' ? selection.id : lastApp;
  const app = appId ? graph.nodes.get(appId) : undefined;
  const selectedNode = selection?.kind === 'app' ? app : undefined;
  const selectedPair =
    selection?.kind === 'pair' ? graph.pairs.get(selection.id) : undefined;
  const activeFilter =
    filter === 'all' || filter === 'quick' || app ? filter : 'all';
  const minimum = Math.max(1, Number(minimumText));
  const subset = useMemo(
    () => graphConnections(graph, activeFilter, app?.id, minimum),
    [graph, activeFilter, app?.id, minimum],
  );
  const index = useMemo(
    () => appSearchIndex(graph, id => identify(id).name),
    [graph, identify],
  );
  const matches = useMemo(() => searchApps(index, query), [index, query]);
  const searchResults = pairPage(matches, searchPage);
  const ordered = useMemo(
    () => sortConnections(subset.connections, sort, id => identify(id).name),
    [subset, sort, identify],
  );
  const shown = pairPage(ordered, page);
  const shownPairs = useMemo(
    () => new Set(subset.connections.map(item => item.pair.id)),
    [subset],
  );
  const nameCounts = useMemo(() => {
    const names = new Map<string, number>();
    for (const appName of index)
      names.set(appName.term, (names.get(appName.term) ?? 0) + 1);
    return names;
  }, [index]);
  const quick = activeFilter === 'quick';
  const measure = quick
    ? 'quick'
    : activeFilter === 'incoming' || activeFilter === 'outgoing'
    ? activeFilter
    : 'app';

  const gesture = useCallback(
    (active: boolean) => {
      if (expanded)
        modalScroll.current?.setNativeProps({ scrollEnabled: !active });
      else onGesture(active);
    },
    [expanded, onGesture],
  );

  function resetFilters() {
    setFilter('all');
    setMinimum('');
    setPage(0);
    setNotice('');
  }

  const choose = useCallback(
    (next: Selection) => {
      if (next?.kind === 'app') {
        setLastApp(next.id);
        setNodePage(0);
        setPage(0);
      }
      onSelect(next);
    },
    [onSelect],
  );

  function searchSelect(id: string) {
    if (
      !subset.nodes.has(id) ||
      (app?.id !== id && activeFilter !== 'all' && !quick)
    ) {
      resetFilters();
      setNotice('Filters cleared to show this app and its connections.');
    } else setNotice('');
    choose({ kind: 'app', id });
    setFocus({ ids: [id] });
    openSearch(false);
    setQuery('');
    Keyboard.dismiss();
  }

  function selectPair(pair: SwitchingPair) {
    if (!shownPairs.has(pair.id)) {
      resetFilters();
      setNotice('Filters cleared to show this connection.');
    }
    if (app) setLastApp(app.id);
    choose({ kind: 'pair', id: pair.id });
    setFocus({ ids: [pair.a, pair.b] });
    const y = Math.max(0, cardY.current + viewportY.current - 6);
    if (expanded) modalScroll.current?.scrollTo({ y, animated: false });
    else onReveal(y);
  }

  const close = () => {
    Keyboard.dismiss();
    setExpanded(false);
  };

  const contents = (
    <>
      <View
        onLayout={event => {
          cardY.current = event.nativeEvent.layout.y;
        }}
      >
        <DashboardPanel>
          <DashboardHeading title="App Switching Map" icon="repeat" />
          <Text style={styles.copy}>
            Each icon is an app. Lines join apps you switched between. Thicker
            lines show more switches. Pinch to zoom and drag to move around.
            Select a line to see its recorded directions.
          </Text>
          <Text style={styles.total}>
            Complete graph · {count(graph.nodes.size, 'app')} ·{' '}
            {count(graph.pairs.size, 'pair')}
            {' · '}
            {count(graph.total, 'app switch', 'app switches')}
            {' · '}
            {count(graph.quick, 'quick switch', 'quick switches')}
          </Text>
          {!graph.nodes.size && (
            <Text style={styles.copy}>
              {graph.total === 0
                ? 'No app switches were recorded in this period.'
                : 'There are no eligible pairs in the available records. See tracking coverage above.'}
            </Text>
          )}
          {!expanded && (
            <Chip
              label="Open Full-Screen Map"
              onPress={() => setExpanded(true)}
            />
          )}
          <TextInput
            accessibilityLabel="Search Apps"
            placeholder="Search Apps"
            placeholderTextColor={ui.secondary}
            style={styles.input}
            value={query}
            autoCapitalize="none"
            autoCorrect={false}
            onFocus={() => openSearch(true)}
            onChangeText={value => {
              setQuery(value);
              setSearchPage(0);
              openSearch(true);
            }}
          />
          {searchOpen && (
            <>
              {searchResults.pairs.map(item => (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name}, ${item.id}`}
                  onPress={() => searchSelect(item.id)}
                  style={styles.searchRow}
                >
                  <ConnectedAppIcon app={identify(item.id)} size={26} />
                  <View style={styles.flex}>
                    <Text style={styles.buttonText}>{item.name}</Text>
                    <Text style={styles.copy}>{item.id}</Text>
                  </View>
                </Pressable>
              ))}
              {!matches.length && (
                <Text style={styles.copy}>
                  No connected apps match your search.
                </Text>
              )}
              <PageControls
                page={searchResults.index}
                pages={searchResults.pages}
                onPage={setSearchPage}
                label="app search results"
              />
              <Chip
                label="Close Search"
                onPress={() => {
                  openSearch(false);
                  Keyboard.dismiss();
                }}
              />
            </>
          )}
          <View style={styles.row}>
            <Chip
              label={filtersOpen ? 'Hide Filters' : 'Connection Filters'}
              onPress={() => openFilters(!filtersOpen)}
            />
            {(activeFilter !== 'all' || minimum > 1) && (
              <Chip label="Reset Filters" onPress={resetFilters} />
            )}
          </View>
          {filtersOpen && (
            <>
              <View style={styles.row}>
                {filters.map(item => (
                  <Chip
                    key={item.id}
                    label={item.label}
                    disabled={item.app && !app}
                    selected={activeFilter === item.id}
                    onPress={() => {
                      setFilter(item.id);
                      setPage(0);
                      setNotice('');
                    }}
                  />
                ))}
              </View>
              <Text style={styles.copy}>
                {app
                  ? `App filter uses ${identify(app.id).name}.`
                  : 'Select an app to use focus, incoming or outgoing filters.'}
              </Text>
              <Text style={styles.copy}>
                {quick
                  ? 'Minimum quick switches per pair'
                  : 'Minimum switches per pair'}
              </Text>
              <TextInput
                accessibilityLabel={
                  quick
                    ? 'Minimum quick switches per pair'
                    : 'Minimum switches per pair'
                }
                style={styles.input}
                value={minimumText}
                placeholder="1"
                placeholderTextColor={ui.secondary}
                keyboardType="number-pad"
                maxLength={9}
                onChangeText={value => {
                  setMinimum(value.replace(/\D/g, ''));
                  setPage(0);
                  setNotice('');
                }}
              />
            </>
          )}
          {notice.length > 0 && (
            <Text accessibilityLiveRegion="polite" style={styles.copy}>
              {notice}
            </Text>
          )}
          <Text style={styles.total}>
            Map and list · {count(subset.nodes.size, 'app')} ·{' '}
            {count(subset.connections.length, 'pair')} ·{' '}
            {count(subset.total, `${measure} switch`, `${measure} switches`)}
          </Text>
          {graph.total === null && (
            <Text style={styles.copy}>
              The period total is unavailable. The map shows eligible pairs in
              the available records.
            </Text>
          )}
          <View
            onLayout={event => {
              viewportY.current = event.nativeEvent.layout.y;
            }}
            style={[
              styles.viewport,
              expanded ? { height: viewportHeight } : styles.inlineViewport,
            ]}
          >
            <ConnectionCanvas
              graph={graph}
              layout={layout}
              subset={subset}
              selection={selection}
              focus={focus}
              memory={memory}
              identify={identify}
              quick={quick}
              onSelect={choose}
              onGesture={gesture}
            />
          </View>
          {selectedNode && (
            <View style={styles.row}>
              <Chip
                label={
                  activeFilter === 'app' ? 'Show All Apps' : 'Focus on App'
                }
                onPress={() => {
                  if (activeFilter === 'app') resetFilters();
                  else {
                    setFilter('app');
                    setMinimum('');
                    setPage(0);
                    setNotice('');
                  }
                }}
              />
              <Chip
                label="Clear Selection"
                onPress={() => {
                  resetFilters();
                  setLastApp(undefined);
                  choose(null);
                }}
              />
            </View>
          )}
          {selectedPair && (
            <Chip label="Clear Selection" onPress={() => choose(null)} />
          )}
        </DashboardPanel>
      </View>
      {selectedNode && (
        <NodeDetails
          key={selectedNode.id}
          node={selectedNode}
          identify={identify}
          quick={selectedNode.quick}
          page={nodePage}
          onPage={setNodePage}
          onPair={selectPair}
        />
      )}
      {selectedPair && (
        <PairDetails
          key={selectedPair.id}
          data={data}
          pair={selectedPair}
          identify={identify}
        />
      )}
      <DashboardPanel>
        <DashboardHeading title="Complete Connections List" icon="layers" />
        <View style={styles.row}>
          {sorts.map(item => (
            <Chip
              key={item.id}
              label={`Sort by ${item.label}`}
              selected={sort === item.id}
              onPress={() => {
                setSort(item.id);
                setPage(0);
              }}
            />
          ))}
        </View>
        {!shown.pairs.length && (
          <Text style={styles.copy}>No recorded pairs match this view.</Text>
        )}
        {shown.pairs.map(({ pair, weight, aToB, bToA }) => {
          const a = identify(pair.a).name;
          const b = identify(pair.b).name;
          const ambiguous =
            (nameCounts.get(a.toLocaleLowerCase()) ?? 0) > 1 ||
            (nameCounts.get(b.toLocaleLowerCase()) ?? 0) > 1;
          return (
            <Pressable
              key={pair.id}
              accessibilityRole="button"
              accessibilityHint="Highlights the line and opens full-period pair details"
              accessibilityState={{ selected: selectedPair?.id === pair.id }}
              testID={`complete-pair-${pair.id}`}
              onPress={() => selectPair(pair)}
              style={[
                styles.pair,
                selectedPair?.id === pair.id && styles.selected,
              ]}
            >
              <PairHeading pair={pair} identify={identify} />
              {ambiguous && (
                <Text style={styles.copy}>
                  {pair.a} ↔ {pair.b}
                </Text>
              )}
              <Text style={styles.total}>
                {pair.total} total · {pair.quick} quick · {percent(pair.share)}{' '}
                of all switches
              </Text>
              <Text style={styles.copy}>
                {a} → {b} · {pair.aToB}
              </Text>
              <Text style={styles.copy}>
                {b} → {a} · {pair.bToA}
              </Text>
              {(quick ||
                activeFilter === 'incoming' ||
                activeFilter === 'outgoing') && (
                <Text style={styles.copy}>
                  In this view · {a} → {b} {aToB} · {b} → {a} {bToA}
                </Text>
              )}
              <View
                style={styles.track}
                accessibilityLabel={`${weight} of ${subset.maxWeight} switches compared with the strongest link in this view`}
              >
                <View
                  style={[
                    styles.strength,
                    { width: `${(100 * weight) / subset.maxWeight}%` },
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
        <PageControls
          page={shown.index}
          pages={shown.pages}
          onPage={setPage}
          label="complete connections"
        />
      </DashboardPanel>
    </>
  );

  if (!expanded) return contents;
  const period =
    data.period === 'today'
      ? 'Today'
      : data.period === 'week'
      ? 'Week'
      : 'Month';
  return (
    <Modal
      visible
      animationType="none"
      presentationStyle="fullScreen"
      onRequestClose={close}
    >
      <SafeAreaView style={styles.modal}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <Text accessibilityRole="header" style={styles.heading}>
              All Connections
            </Text>
            <Text style={styles.copy}>
              {period} · {data.startDate} to {data.endDate}
            </Text>
            {data.coverage !== 'observed' && (
              <Text style={styles.copy}>
                Tracking gaps can leave switches unrecorded.
              </Text>
            )}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close Full-Screen Map"
            onPress={close}
            style={styles.button}
          >
            <LineIcon name="arrow" color={ui.primary} />
            <Text style={styles.buttonText}>Close</Text>
          </Pressable>
        </View>
        <ScrollView
          ref={modalScroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.modalContent}
        >
          {contents}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const base = StyleSheet.create({
  modal: { flex: 1, backgroundColor: c.background },
  modalContent: {
    padding: 12,
    gap: 10,
    width: '100%',
    maxWidth: 860,
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  heading: { color: c.ink, fontSize: 20, fontWeight: '700' },
  flex: { flex: 1 },
  viewport: { gap: 8 },
  inlineViewport: { height: 330 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  button: {
    alignSelf: 'flex-start',
    justifyContent: 'center',
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#E8F5EE',
  },
  selected: {
    backgroundColor: '#CFEADB',
    borderColor: '#6DAE94',
    borderWidth: 1,
  },
  disabled: { opacity: 0.55 },
  buttonText: { color: c.darkGreen, fontWeight: '700', flexShrink: 1 },
  input: {
    minHeight: 44,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#A8C8B5',
    backgroundColor: '#F3F8F5',
    color: c.ink,
  },
  copy: { color: c.secondary, fontSize: 13 },
  total: { color: c.ink, fontSize: 13, fontWeight: '700' },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    padding: 6,
    borderRadius: 10,
    backgroundColor: '#F3F8F5',
  },
  pair: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D1E7DB',
    padding: 10,
    gap: 5,
  },
  track: {
    height: 5,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#D1E7DB',
  },
  strength: { height: '100%', borderRadius: 4, backgroundColor: '#3A9974' },
});
