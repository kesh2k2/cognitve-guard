import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Pressable, StyleSheet, Text, View} from 'react-native';
import {useFocusedUsageRefresh} from '../../hooks/useFocusedUsageRefresh';
import type {UsageRefreshMode} from '../../hooks/useFocusedUsageRefresh';
import Svg, {Circle} from 'react-native-svg';
import {getAppSessionAnalytics} from '../../services/usage/sessionAnalyticsService';
import type {SessionAnalytics} from '../../services/usage/sessionAnalyticsService';
import colors from '../../theme/colors';
import {useThemedStyles, useUiTheme} from '../../theme/ThemeProvider';

type Props = {
  packageName: string;
  startDate: string;
  endDate: string;
  refreshKey: number;
  onRefreshComplete?: () => void;
};
const green = '#145C3C';
const shades = ['#176B43', '#56A67A', '#9BCDB0', '#D4E8DB'];
const labels = ['Quick visits', 'Regular visits', 'Longer visits', 'Long visits'];
const ranges = ['5 min or less', 'Over 5 to under 15 min', '15 to under 30 min', '30 min or more'];
function duration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  if (ms > 0 && seconds === 0) return '<1s';
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60, s = seconds % 60;
  return [h ? `${h}h` : '', m ? `${m}m` : '', s ? `${s}s` : ''].filter(Boolean).join(' ') || '0s';
}
const time = (ms: number) => new Date(ms).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit', second:'2-digit'});
export default function SessionIntelligence({
  packageName,
  startDate,
  endDate,
  refreshKey,
  onRefreshComplete,
}: Props) {
  const s = useThemedStyles(sBase);
  const ui = useUiTheme();
  const key = JSON.stringify([packageName,startDate,endDate]);
  const previousRefreshKey = useRef(refreshKey);
  const [result,setResult] = useState<{key:string;data:SessionAnalytics;updated:number}|null>(null);
  const [error,setError] = useState<string|null>(null);
  const [selected,setSelected] = useState<number|null>(null);
  const [day,setDay] = useState<string|null>(null);
  const [limit,setLimit] = useState(5);
  useEffect(()=>{setSelected(null);setDay(null);setLimit(5);},[key]);
  const load = useCallback(async (_mode: UsageRefreshMode, isCurrent: () => boolean) => {
    try {
      const data = await getAppSessionAnalytics(packageName, startDate, endDate);
      if (isCurrent()) {
        setResult({key, data, updated: data.snapshotAtMs ?? Date.now()});
        setError(null);
      }
    } catch {
      if (isCurrent()) setError(key);
    } finally {
      if (isCurrent()) onRefreshComplete?.();
    }
  }, [key, packageName, startDate, endDate, onRefreshComplete]);
  const refresh = useFocusedUsageRefresh(load);
  useEffect(() => {
    if (refreshKey !== previousRefreshKey.current) {
      previousRefreshKey.current = refreshKey;
      refresh();
    }
  }, [refreshKey, refresh]);
  const current=result?.key===key?result:null;
  const a=current?.data;
  const buckets=a?[a.distribution.short,a.distribution.medium,a.distribution.extended,a.distribution.long]:[];
  const peak=Math.max(1,...(a?.dailyAnalytics.map(d=>d.sessionCount)??[]));
  const chosen=a?.dailyAnalytics.find(d=>d.date===day);
  const dayStart=day?new Date(`${day}T00:00:00`):null;
  const dayEnd=dayStart?new Date(dayStart.getFullYear(),dayStart.getMonth(),dayStart.getDate()+1):null;
  const visits=a?.recentSessions.filter(r=>!dayStart||!dayEnd||(r.startTimestamp<dayEnd.getTime()&&r.endTimestamp>dayStart.getTime()))??[];
  const circumference=2*Math.PI*75;
  return <View style={s.card}>
    <Text style={s.title}>Your Usage Habits</Text>
    <Text style={s.muted}>{startDate} — {endDate}</Text>
    <View style={s.note}><Text style={s.heading}>What is a session?</Text><Text style={s.muted}>A session is a recorded period of using an app. Leaving the app or locking your phone can end a session. Only completed visits are counted here.</Text></View>
    {current && <Text style={s.muted}>Snapshot time: {time(current.updated)} · Refreshes automatically while open</Text>}
    {error===key && <View style={s.note}><Text style={s.muted}>Could not refresh. {a?'Showing last available results.':'Check Usage Access.'}</Text><Pressable onPress={refresh}><Text style={s.action}>Try again</Text></Pressable></View>}
    {!a ? error!==key && <ActivityIndicator color={ui.paint(green, 'graphic')}/> : !a.hasRecordedSessions ? <Text style={s.muted}>No completed visits recorded for this period. Records may be missing.</Text> : <>
      <View style={s.metrics}>{[
        ['Recorded visits',String(a.sessionCount),'Periods of app use'],['Average visit',duration(a.averageSessionDurationMs),'Time per visit'],['Longest visit',duration(a.longestSessionDurationMs),'Longest recorded period'],['Total recorded time',duration(a.totalDurationMs),'Completed visits combined'],
      ].map(([label,value,help])=><View key={label} style={s.metric}><Text style={s.muted}>{label}</Text><Text style={s.value}>{value}</Text><Text style={s.muted}>{help}</Text></View>)}</View>
      <Text style={s.heading}>How long do you usually stay?</Text>
      <View style={s.donut}><Svg width={190} height={190} viewBox="0 0 190 190"><Circle cx={95} cy={95} r={75} stroke={ui.paint("#E4ECE6", 'graphic')} strokeWidth={24} fill="none"/>{buckets.map((n,i)=>n>0?<Circle key={i} cx={95} cy={95} r={75} fill="none" stroke={shades[i]} strokeWidth={selected===i?29:24} opacity={selected===null||selected===i?1:0.25} strokeDasharray={[n/a.sessionCount*circumference,circumference]} strokeDashoffset={-buckets.slice(0,i).reduce((x,y)=>x+y,0)/a.sessionCount*circumference} rotation={-90} originX={95} originY={95}/>:null)}</Svg><View pointerEvents="none" style={s.center}><Text style={s.value}>{selected===null?a.sessionCount:`${(buckets[selected]/a.sessionCount*100).toFixed(1)}%`}</Text><Text style={s.muted}>{selected===null?'Recorded visits':labels[selected]}</Text></View></View>
      {buckets.map((n,i)=><Pressable key={i} accessibilityRole="button" accessibilityState={{selected:selected===i}} onPress={()=>setSelected(v=>v===i?null:i)} style={[s.legend,selected===i&&s.note]}><View style={[s.swatch,{backgroundColor:shades[i]}]}/><View style={{flex:1}}><Text style={s.heading}>{labels[i]}</Text><Text style={s.muted}>{ranges[i]}</Text></View><Text style={s.heading}>{n} · {(n/a.sessionCount*100).toFixed(1)}%</Text></Pressable>)}
      <Text style={s.muted}>Tap a category to explore its share of visits.</Text>
      <Text style={s.heading}>What your usage tells you</Text>
      <View style={s.note}><Text style={s.heading}>{a.shortSessionPercentage>50?'Most of your visits are brief':'Your visits have different lengths'}</Text><Text style={s.muted}>{a.shortSessionCount} of {a.sessionCount} recorded visits lasted five minutes or less. Together, all your recorded visits added up to {duration(a.totalDurationMs)}.</Text></View>
      <View style={s.note}><Text style={s.heading}>{a.longSessionCount>0?'Make room for breaks':'Notice when you return'}</Text><Text style={s.muted}>{a.longSessionCount>0?`${a.longSessionCount} visits lasted at least 30 minutes. If appropriate, take a short break during longer visits.`:'If you want fewer interruptions, try grouping app visits or opening the app with a purpose.'}</Text></View>
      <Text style={s.heading}>Visits by day</Text>
      <View style={s.chart}>{a.dailyAnalytics.map(d=><Pressable key={d.date} accessibilityRole="button" accessibilityLabel={`${d.date}: ${d.sessionCount} visits`} onPress={()=>{setDay(v=>v===d.date?null:d.date);setLimit(5);}} style={s.slot}><View style={[s.bar,{height:d.hasRecordedSessions?Math.max(2,d.sessionCount/peak*85):4,backgroundColor:ui.paint(!d.hasRecordedSessions?'#BFC8C2':day===d.date?green:'#80B99A', 'surface')}]}/></Pressable>)}</View>
      <Text style={s.muted}>{chosen?`${chosen.date}: ${chosen.sessionCount} visits started · ${duration(chosen.totalDurationMs)} recorded`:'Tap a day to filter recent visits. Grey means no records.'}</Text>
      <Text style={s.heading}>Recent visits</Text>
      <Text style={s.muted}>Start and end times are limited to the selected period. Gaps do not necessarily mean your screen was off.</Text>
      {visits.slice(0,limit).map(r=><View key={`${r.startTimestamp}-${r.endTimestamp}`} style={s.visit}><View style={{flex:1,gap:3}}><Text style={s.heading}>{new Date(r.startTimestamp).toLocaleDateString()}</Text><Text style={s.muted}>{time(r.startTimestamp)} – {time(r.endTimestamp)}</Text></View><Text style={s.heading}>{duration(r.durationMs)}</Text></View>)}
      {visits.length===0&&<Text style={s.muted}>No recorded visits for this day.</Text>}
      {visits.length>limit&&<Pressable onPress={()=>setLimit(n=>n+10)}><Text style={s.action}>Show more visits</Text></Pressable>}
      <Text style={s.muted}>Today includes completed visits so far. These records describe app use, not attention, addiction or cognitive health.</Text>
    </>}
  </View>;
}
const sBase=StyleSheet.create({card:{backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:20,padding:18,gap:14,marginBottom:12},title:{fontSize:20,fontWeight:'700',color:colors.textPrimary},heading:{fontSize:14,fontWeight:'600',color:colors.textPrimary},muted:{fontSize:12,lineHeight:19,color:colors.textSecondary},note:{backgroundColor:'#F1F7F3',padding:12,borderRadius:12,gap:5},metrics:{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',rowGap:10},metric:{width:'48%',backgroundColor:'#F1F7F3',borderRadius:14,padding:12,gap:5},value:{fontSize:21,fontWeight:'700',color:green},donut:{alignSelf:'center',width:190,height:190},center:{...StyleSheet.absoluteFill,alignItems:'center',justifyContent:'center'},legend:{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:5},swatch:{width:12,height:12,borderRadius:4},chart:{height:90,flexDirection:'row',alignItems:'flex-end',gap:2},slot:{flex:1,height:90,justifyContent:'flex-end'},bar:{width:'100%',borderTopLeftRadius:3,borderTopRightRadius:3},visit:{flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderBottomColor:colors.border,paddingVertical:10,gap:8},action:{color:green,fontWeight:'700',paddingVertical:8}});
