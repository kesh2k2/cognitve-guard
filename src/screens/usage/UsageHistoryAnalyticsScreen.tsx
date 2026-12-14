import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Animated, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {getAppAnalytics} from '../../services/usage/appAnalyticsService';
import {usageComparisonCaption} from '../../services/usage/usageComparisonService';
import type {AppAnalytics, AnalyticsPeriod} from '../../services/usage/appAnalyticsService';
import colors from '../../theme/colors';
import {useFocusEffect} from '@react-navigation/native';
import {USAGE_REFRESH_MS, useFocusedUsageRefresh} from '../../hooks/useFocusedUsageRefresh';
import type {UsageRefreshMode} from '../../hooks/useFocusedUsageRefresh';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';
import {useReducedMotion} from '../../components/motion';

type Props = NativeStackScreenProps<RootStackParamList, 'UsageHistoryAnalytics'>;
const periods: AnalyticsPeriod[] = ['today', 'week', 'month'];
const green = '#145C3C';
const pale = '#E4F0E8';
function duration(ms: number | null): string {
  if (ms === null) return 'Unavailable';
  if (ms > 0 && ms < 60000) return '<1m';
  const m = Math.floor(ms / 60000);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
}
function Metric({label, value, detail}: {label: string; value: string; detail: string}) {
  const s = useThemedStyles(sBase);
  return <View style={s.metric}><Text style={s.muted}>{label}</Text><Text style={s.metricValue}>{value}</Text><Text style={s.small}>{detail}</Text></View>;
}
function UsageHistoryAnalyticsScreen({route, navigation}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const insets = useSafeAreaInsets();
  const {packageName, appName, appIcon} = route.params;
  const [iconFailed, setIconFailed] = useState(false);
  useEffect(() => {setIconFailed(false);}, [appIcon]);
  const period = route.params.selectedPeriod ?? route.params.period;
  const [data, setData] = useState<AppAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const animation = useRef(new Animated.Value(1)).current;
  const reduceMotion = useReducedMotion();
  const reduced = useRef(reduceMotion);
  useEffect(() => {
    reduced.current = reduceMotion;
    if (reduceMotion) {
      animation.stopAnimation();
      animation.setValue(1);
    }
  }, [animation, reduceMotion]);
  const requestAnalytics = useCallback(async (mode: UsageRefreshMode, isCurrent: () => boolean) => {
    if (mode !== 'poll') setLoading(true);
    setError(false);
    try {
      const result = await getAppAnalytics(packageName, period);
      if (!isCurrent()) return;
      setData(result);
      if (mode !== 'poll' && !reduced.current) {
        animation.setValue(0);
        Animated.timing(animation, {toValue: 1, duration: 200, useNativeDriver: true}).start();
      }
    } catch {
      if (isCurrent()) {setError(true); setData(null);}
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [packageName, period, animation]);
  const load = useFocusedUsageRefresh(requestAnalytics, period === 'today' ? USAGE_REFRESH_MS : 15_000);
  useFocusEffect(useCallback(() => () => animation.stopAnimation(), [animation]));
  const a = data?.period === period && data.packageName === packageName ? data : null;
  useEffect(() => setSelected(null), [packageName, period]);
  const chosen = a?.daily.find(d => d.date === selected);
  const share = a?.usageSharePercent ?? null;
  const projected = a?.annualProjectionDays ?? null;
  return <View style={[s.root, {paddingTop: insets.top, paddingBottom: insets.bottom}]}>
      <View style={s.header}>
        <Pressable
          style={s.back}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back">

          <View style={s.arrow} />

        </Pressable>

        <Text style={s.heading}>
          Usage History & Trends
        </Text>
      </View>

    <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={ui.paint(green, 'accent')} colors={[ui.paint(green, 'accent')]}/>}>
      <View style={s.profile}>

        {appIcon && !iconFailed ? (
          <Image
            source={{uri: appIcon}}
            style={s.icon}
            onError={() => setIconFailed(true)}
          />
        ) : (
          <View style={[s.icon, s.fallback]}>
            <Text style={s.fallbackText}>
              {appName.charAt(0).toUpperCase()}
            </Text>
          </View>
        )}

        <View style={s.flex}>
          <Text style={s.name}>
            {appName}
          </Text>

          <Text style={s.muted}>
            {packageName}
          </Text>
        </View>

      </View>

      <View style={s.segment}>{periods.map(p => <Pressable key={p} accessibilityRole="button" accessibilityState={{selected: p === period}} onPress={() => navigation.setParams({selectedPeriod: p})} style={[s.segmentItem,p === period && s.segmentActive]}><Text style={s.segmentText}>{p.charAt(0).toUpperCase()+p.slice(1)}</Text></Pressable>)}</View>
      {error ? <View style={s.card}><Text style={s.title}>Unable to load analytics</Text><Text style={s.muted}>Check Usage Access and try again.</Text><Pressable onPress={load} style={s.retry}><Text style={s.white}>Try again</Text></Pressable></View> : !a ? <View style={s.card}><ActivityIndicator color={ui.paint(green, 'graphic')}/><Text style={s.muted}>Loading recorded usage…</Text></View> : <Animated.View style={{opacity: animation, transform: [{translateY: animation.interpolate({inputRange:[0,1],outputRange:[8,0]})}]}}>
        <View style={s.hero}><Text style={s.heroLabel}>{a.includesLegacy ? 'RECORDED APP USAGE' : 'COMPLETED APP USAGE'}</Text><Text style={s.heroValue}>{duration(a.totalUsageMs)}</Text><Text style={s.heroLabel}>{a.startDate} — {a.endDate}</Text><Text style={s.white}>{share === null ? 'Usage share unavailable' : `${share.toFixed(1)}% of recorded app usage`}</Text>{share !== null && <View style={s.track}><View style={[s.fill,{width: `${Math.max(0,Math.min(100,share))}%` as `${number}%`}]}/></View>}<Text style={s.heroLabel}>{a.recordedDays} of {a.expectedDays} dates with records</Text></View>
        <Text style={s.muted}>{usageComparisonCaption(a.comparison)}</Text>
        {a.includesLegacy && <Text style={s.muted}>
          Includes older totals for dates without sessions. Completed sessions: {duration(a.completedUsageMs)}.
        </Text>}
        {a.todayCoverage !== 'observed' && <Text style={s.muted}>Today's event coverage may be incomplete.</Text>}

        <View style={s.row}><Metric label="Daily average" value={duration(a.averageDailyMs)} detail="Per date with records"/><Metric label="Highest day" value={duration(a.highestDay?.usageMs ?? null)} detail={a.highestDay?.date ?? 'No positive record'}/></View>
        <View style={s.row}><Metric label="Active days" value={`${a.activeDays} / ${a.recordedDays}`} detail="Among recorded dates"/><Metric label="Usage change" value={a.growthPercent === null ? 'Unavailable' : `${a.growthPercent > 0 ? '+' : ''}${a.growthPercent.toFixed(1)}%`} detail={a.growthPercent === null ? 'Comparable history needed' : `${a.comparisonDays} comparable days; excludes today`}/></View>
        <View style={s.card}><Text style={s.title}>Your digital rhythm</Text><Text style={s.muted}>Tap a date to explore recorded usage.</Text><View style={s.chart}>{a.daily.map(d => <Pressable key={d.date} accessibilityRole="button" accessibilityLabel={`${d.date}: ${duration(d.usageMs)}`} onPress={() => setSelected(d.date)} accessibilityState={{selected: selected === d.date}} style={s.barSlot}><View style={[s.bar,{height: d.usageMs === null ? 8 : (d.intensity ?? 0)*110, backgroundColor: ui.paint(d.usageMs === null ? '#BFC8C2' : selected === d.date ? green : '#80B99A', 'surface')}]}/></Pressable>)}</View><View style={s.between}><Text style={s.small}>{a.startDate}</Text><Text style={s.small}>{a.endDate}</Text></View><Text style={s.muted}>{chosen ? `${chosen.date}: ${duration(chosen.usageMs)}${chosen.isToday ? ' (partial)' : ''}` : 'Grey marks indicate missing records; empty bars indicate no recorded use.'}</Text></View>
        <View style={s.card}><Text style={s.title}>Usage heatmap</Text><Text style={s.muted}>Relative intensity within this period</Text><View style={s.heatmap}>{a.daily.map(d => <Pressable key={d.date} accessibilityRole="button" accessibilityLabel={`${d.date}: ${duration(d.usageMs)}`} onPress={() => setSelected(d.date)} accessibilityState={{selected: selected === d.date}} style={[s.tile,{backgroundColor: ui.paint(d.intensity === null ? '#E1E3E2' : ['#E4F0E8','#C2DFCD','#8DC4A3','#4D9B70',green][Math.ceil(d.intensity*4)], 'surface'),borderColor: ui.paint(selected === d.date ? green : 'transparent', 'border')}]}><Text style={[s.tileText,{color: ui.paint((d.intensity ?? 0) > .5 ? '#FFFFFF' : green, 'text')}]}>{d.date.slice(-2)}</Text></Pressable>)}</View><Text style={s.small}>{chosen ? `${chosen.date}: ${duration(chosen.usageMs)}` : 'Light to dark: lower to higher · Grey: missing'}</Text></View>
        <View style={s.card}><Text style={s.muted}>YOUR YEAR IN PERSPECTIVE</Text><Text style={s.big}>{projected === null ? 'Not enough history' : `${projected.toFixed(1)} days`}</Text><Text style={s.muted}>Equivalent full days per year if the last seven completed calendar days' recorded usage rate continues. Not a prediction.</Text>{projected !== null && <View style={s.year}>{Array.from({length:365},(_,i) => <View key={i} style={[s.dot,{backgroundColor: ui.paint(i < Math.round(projected) ? green : pale, 'surface')}]}/>)}</View>}</View>
        <View style={s.card}><Text style={s.title}>Time in perspective</Text><Text style={s.big}>{a.studySessionEquivalent === null ? 'Unavailable' : a.studySessionEquivalent}</Text><Text style={s.muted}>Equivalent 30-minute study blocks in this period. This is a time comparison, not a judgment about your usage.</Text></View>
        <View style={s.card}><Text style={s.title}>Understand your habits</Text>{a.insights.map((insight,i) => <Text key={i} style={s.insight}>{insight}</Text>)}<Text style={s.small}>Dates with records may still be incomplete. No recorded use is not proof of no use.</Text></View>
      </Animated.View>}
      <Text style={s.footer}>Analytics calculated locally on your device.</Text>
    </ScrollView>
  </View>;
}
const sBase = StyleSheet.create({
 root:{flex:1,backgroundColor:colors.background}, header:{flexDirection:'row',alignItems:'center',paddingHorizontal:20,paddingVertical:12,gap:14}, back:{width:44,height:44,borderRadius:14,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,alignItems:'center',justifyContent:'center'}, arrow:{width:12,height:12,borderLeftWidth:2,borderBottomWidth:2,borderColor:colors.primary,transform:[{rotate:'45deg'}],marginLeft:4}, heading:{fontSize:19,fontWeight:'700',color:colors.textPrimary}, content:{paddingHorizontal:20,paddingBottom:24,gap:16}, profile:{flexDirection:'row',alignItems:'center',gap:14,paddingVertical:10}, flex:{flex:1}, icon:{width:64,height:64,borderRadius:18}, fallback:{backgroundColor:green,alignItems:'center',justifyContent:'center'}, fallbackText:{color:'#FFFFFF',fontSize:28,fontWeight:'700'}, name:{fontSize:25,fontWeight:'700',color:colors.textPrimary}, muted:{fontSize:13,lineHeight:20,color:colors.textSecondary}, small:{fontSize:11,lineHeight:17,color:colors.textMuted}, segment:{flexDirection:'row',backgroundColor:pale,padding:4,borderRadius:14}, segmentItem:{flex:1,paddingVertical:12,alignItems:'center',borderRadius:11}, segmentActive:{backgroundColor:'#FFFFFF',elevation:1}, segmentText:{fontWeight:'600',color:green}, hero:{backgroundColor:green,borderRadius:24,padding:22,gap:10,marginBottom:12}, heroLabel:{color:'#C3E5D0',fontSize:12,lineHeight:18}, heroValue:{color:'#FFFFFF',fontSize:36,fontWeight:'700'}, white:{color:'#FFFFFF',fontSize:14}, track:{height:7,borderRadius:5,backgroundColor:'#FFFFFF35',overflow:'hidden'}, fill:{height:7,backgroundColor:'#FFFFFF',borderRadius:5}, row:{flexDirection:'row',gap:10,marginBottom:10}, metric:{flex:1,backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:18,padding:14,gap:6}, metricValue:{fontSize:19,fontWeight:'700',color:green}, card:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:20,padding:18,gap:10,marginBottom:12}, title:{fontSize:18,fontWeight:'700',color:colors.textPrimary}, big:{fontSize:28,fontWeight:'700',color:green}, chart:{height:122,flexDirection:'row',alignItems:'flex-end',gap:2,borderBottomWidth:1,borderColor:colors.border}, barSlot:{flex:1,height:120,justifyContent:'flex-end'}, bar:{width:'100%',borderTopLeftRadius:4,borderTopRightRadius:4}, between:{flexDirection:'row',justifyContent:'space-between'}, heatmap:{flexDirection:'row',flexWrap:'wrap',gap:5}, tile:{width:32,height:32,borderRadius:6,borderWidth:2,alignItems:'center',justifyContent:'center'}, tileText:{fontSize:11,fontWeight:'600'}, year:{flexDirection:'row',flexWrap:'wrap',gap:3}, dot:{width:8,height:8,borderRadius:2}, insight:{fontSize:14,lineHeight:22,color:colors.textPrimary,borderBottomWidth:1,borderColor:colors.border,paddingBottom:10}, footer:{textAlign:'center',color:colors.textMuted,fontSize:12,paddingVertical:8}, retry:{backgroundColor:green,padding:12,borderRadius:12,alignItems:'center'}
});
export default UsageHistoryAnalyticsScreen;
