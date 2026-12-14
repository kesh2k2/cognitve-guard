import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Animated, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import type {RootStackParamList} from '../../navigation/types';
import {getAppAnalytics} from '../../services/usage/appAnalyticsService';
import {usageComparisonCaption} from '../../services/usage/usageComparisonService';
import type {AppAnalytics, AnalyticsPeriod} from '../../services/usage/appAnalyticsService';
import colors from '../../theme/colors';
import Svg, {Path} from 'react-native-svg';
import {useFocusEffect} from '@react-navigation/native';
import {USAGE_REFRESH_MS, useFocusedUsageRefresh} from '../../hooks/useFocusedUsageRefresh';
import type {UsageRefreshMode} from '../../hooks/useFocusedUsageRefresh';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';
import {useReducedMotion} from '../../components/motion';

type Props = NativeStackScreenProps<RootStackParamList, 'AppAnalytics'>;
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
function AppAnalyticsScreen({route, navigation}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const insets = useSafeAreaInsets();
  const {packageName, appName, appIcon} = route.params;
  const [iconFailed, setIconFailed] = useState(false);
  useEffect(() => {setIconFailed(false);}, [appIcon]);
  const period = route.params.selectedPeriod ?? route.params.initialPeriod ?? 'today';
  const [data, setData] = useState<AppAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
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
  const share = a?.usageSharePercent ?? null;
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
          App Usage Analytics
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

      <View style={s.segment}>{periods.map(p => <Pressable key={p} testID={`app-analytics-period-${p}`} accessibilityRole="button" accessibilityState={{selected: p === period}} onPress={() => navigation.setParams({selectedPeriod: p})} style={[s.segmentItem,p === period && s.segmentActive]}><Text style={s.segmentText}>{p.charAt(0).toUpperCase()+p.slice(1)}</Text></Pressable>)}</View>
      {error ? <View style={s.card}><Text style={s.title}>Unable to load analytics</Text><Text style={s.muted}>Check Usage Access and try again.</Text><Pressable onPress={load} style={s.retry}><Text style={s.white}>Try again</Text></Pressable></View> : !a ? <View style={s.card}><ActivityIndicator color={ui.paint(green, 'graphic')}/><Text style={s.muted}>Loading recorded usage…</Text></View> : <Animated.View style={{opacity: animation, transform: [{translateY: animation.interpolate({inputRange:[0,1],outputRange:[8,0]})}]}}>
        <View style={s.hero}><Text style={s.heroLabel}>{a.includesLegacy ? 'RECORDED APP USAGE' : 'COMPLETED APP USAGE'}</Text><Text style={s.heroValue}>{duration(a.totalUsageMs)}</Text><Text style={s.heroLabel}>{a.startDate} — {a.endDate}</Text><Text style={s.white}>{share === null ? 'Usage share unavailable' : `${share.toFixed(1)}% of recorded app usage`}</Text>{share !== null && <View style={s.track}><View style={[s.fill,{width: `${Math.max(0,Math.min(100,share))}%` as `${number}%`}]}/></View>}<Text style={s.heroLabel}>{a.recordedDays} of {a.expectedDays} dates with records</Text></View>
        <Text style={s.muted}>{usageComparisonCaption(a.comparison)}</Text>
        {a.includesLegacy && <Text style={s.muted}>
          Includes older totals for dates without sessions. Completed sessions: {duration(a.completedUsageMs)}.
        </Text>}
        {a.todayCoverage !== 'observed' && <Text style={s.muted}>Today’s tracking coverage may be incomplete.</Text>}

        <View style={s.row}><Metric label="Daily average" value={duration(a.averageDailyMs)} detail="Per date with records"/><Metric label="Highest day" value={duration(a.highestDay?.usageMs ?? null)} detail={a.highestDay?.date ?? 'No positive record'}/></View>
        <Text style={[s.title, {marginBottom: 12}]}>Explore your activity</Text>
        {([
          ['SessionAnalytics', 'App Visits', 'See how often you visited and how long visits lasted', 'M12 3v9h9 M21 12a9 9 0 1 1-9-9'],
          ['HourlyAnalytics', 'Hourly Usage Patterns', 'See your busiest hours and usage heatmap', 'M4 20V12 M10 20V5 M16 20V9 M22 20V3'],
          ['NightTimeAnalytics', 'Night-time Habits', 'See evening and early-morning app use', 'M20.9 13.35A9 9 0 0 1 10.65 3.1 9 9 0 1 0 20.9 13.35Z'],
          ['UsageHistoryAnalytics', 'Usage History & Trends', 'See recorded app use across dates', 'M3 3v18h18 M6 15l5-5 4 3 6-8'],
        ] as const).map(([name, title, description, symbol]) => (
          <Pressable key={name} accessibilityRole="button" accessibilityLabel={title}
            onPress={() => navigation.navigate(name, {packageName, appName, appIcon, startDate: a.startDate, endDate: a.endDate, period})}
            style={({pressed}) => [s.card, {flexDirection: 'row', alignItems: 'center', padding: 14, opacity: pressed ? 0.7 : 1}]}>
            <View style={{width: 40, height: 40, borderRadius: 12, backgroundColor: pale, alignItems: 'center', justifyContent: 'center'}}><Svg width={23} height={23} viewBox="0 0 24 24"><Path d={symbol} stroke={ui.paint(green, 'graphic')} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none"/></Svg></View>
            <View style={s.flex}><Text style={{fontSize: 15, fontWeight: '700', color: ui.paint(colors.textPrimary, 'text')}}>{title}</Text><Text style={s.small}>{description}</Text></View>
            <View style={[s.arrow, {transform: [{rotate: '225deg'}], marginLeft: 0, marginRight: 4}]}/>
          </Pressable>
        ))}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Behaviour Intelligence"
          accessibilityHint={`Explore behavioural patterns for ${appName}`}
          onPress={() =>
            navigation.navigate(
              'BehaviourIntelligence',
              {
                scope: 'application',
                packageName,
                appName,
                appIcon: iconFailed
                  ? undefined
                  : appIcon,
                period,
              },
            )
          }
          style={({pressed}) => [
            s.card,
            {
              flexDirection: 'row',
              alignItems: 'center',
              padding: 14,
              opacity: pressed ? 0.7 : 1,
            },
          ]}>

          <View
            style={{
              width: 40,
              height: 40,
              borderRadius: 12,
              backgroundColor: pale,
              alignItems: 'center',
              justifyContent: 'center',
            }}>

            <Svg
              width={23}
              height={23}
              viewBox="0 0 24 24">

              <Path
                d="M2 12h5l3-8 4 16 3-8h5"
                stroke={ui.paint(green, 'graphic')}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />

            </Svg>

          </View>

          <View style={s.flex}>

            <Text
              style={{
                fontSize: 15,
                fontWeight: '700',
                color: ui.paint(colors.textPrimary, 'text'),
              }}>
              Behaviour Intelligence
            </Text>

            <Text style={s.small}>
              Behaviour patterns, personal trends
              and intelligent insights
            </Text>

          </View>

          <View
            style={[
              s.arrow,
              {
                transform: [{rotate: '225deg'}],
                marginLeft: 0,
                marginRight: 4,
              },
            ]}
          />

        </Pressable>
      </Animated.View>}
      <Text style={s.footer}>Analytics calculated locally on your device.</Text>
    </ScrollView>
  </View>;
}
const sBase = StyleSheet.create({
 root:{flex:1,backgroundColor:colors.background}, header:{flexDirection:'row',alignItems:'center',paddingHorizontal:20,paddingVertical:12,gap:14}, back:{width:44,height:44,borderRadius:14,backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,alignItems:'center',justifyContent:'center'}, arrow:{width:12,height:12,borderLeftWidth:2,borderBottomWidth:2,borderColor:colors.primary,transform:[{rotate:'45deg'}],marginLeft:4}, heading:{fontSize:19,fontWeight:'700',color:colors.textPrimary}, content:{paddingHorizontal:20,paddingBottom:24,gap:16}, profile:{flexDirection:'row',alignItems:'center',gap:14,paddingVertical:10}, flex:{flex:1}, icon:{width:64,height:64,borderRadius:18}, fallback:{backgroundColor:green,alignItems:'center',justifyContent:'center'}, fallbackText:{color:'#FFFFFF',fontSize:28,fontWeight:'700'}, name:{fontSize:25,fontWeight:'700',color:colors.textPrimary}, muted:{fontSize:13,lineHeight:20,color:colors.textSecondary}, small:{fontSize:11,lineHeight:17,color:colors.textMuted}, segment:{flexDirection:'row',backgroundColor:pale,padding:4,borderRadius:14}, segmentItem:{flex:1,paddingVertical:12,alignItems:'center',borderRadius:11}, segmentActive:{backgroundColor:'#FFFFFF',elevation:1}, segmentText:{fontWeight:'600',color:green}, hero:{backgroundColor:green,borderRadius:24,padding:22,gap:10,marginBottom:12}, heroLabel:{color:'#C3E5D0',fontSize:12,lineHeight:18}, heroValue:{color:'#FFFFFF',fontSize:36,fontWeight:'700'}, white:{color:'#FFFFFF',fontSize:14}, track:{height:7,borderRadius:5,backgroundColor:'#FFFFFF35',overflow:'hidden'}, fill:{height:7,backgroundColor:'#FFFFFF',borderRadius:5}, row:{flexDirection:'row',gap:10,marginBottom:10}, metric:{flex:1,backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:18,padding:14,gap:6}, metricValue:{fontSize:19,fontWeight:'700',color:green}, card:{backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:20,padding:18,gap:10,marginBottom:12}, title:{fontSize:18,fontWeight:'700',color:colors.textPrimary}, big:{fontSize:28,fontWeight:'700',color:green}, chart:{height:122,flexDirection:'row',alignItems:'flex-end',gap:2,borderBottomWidth:1,borderColor:colors.border}, barSlot:{flex:1,height:120,justifyContent:'flex-end'}, bar:{width:'100%',borderTopLeftRadius:4,borderTopRightRadius:4}, between:{flexDirection:'row',justifyContent:'space-between'}, heatmap:{flexDirection:'row',flexWrap:'wrap',gap:5}, tile:{width:32,height:32,borderRadius:6,borderWidth:2,alignItems:'center',justifyContent:'center'}, tileText:{fontSize:11,fontWeight:'600'}, year:{flexDirection:'row',flexWrap:'wrap',gap:3}, dot:{width:8,height:8,borderRadius:2}, insight:{fontSize:14,lineHeight:22,color:colors.textPrimary,borderBottomWidth:1,borderColor:colors.border,paddingBottom:10}, footer:{textAlign:'center',color:colors.textMuted,fontSize:12,paddingVertical:8}, retry:{backgroundColor:green,padding:12,borderRadius:12,alignItems:'center'}
});
export default AppAnalyticsScreen;
