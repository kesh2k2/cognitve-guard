import React from 'react';
import { StyleSheet, View } from 'react-native';
import { mix } from '../../../theme/appearance';
import { useUiTheme } from '../../../theme/ThemeProvider';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';

export function GradientFill({ start, end }: { start: string; end: string }) {
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessible={false}
    >
      <Svg width="100%" height="100%" accessible={false}>
        <Defs>
          <LinearGradient id="fill" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={start} />
            <Stop offset="100%" stopColor={end} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#fill)" />
      </Svg>
    </View>
  );
}

export function DashboardShield() {
  return (
    <Svg width={49} height={54} viewBox="0 0 48 54" accessible={false}>
      <Defs>
        <LinearGradient id="shield" x1="2%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor="#0B8D50" />
          <Stop offset="100%" stopColor="#045432" />
        </LinearGradient>
      </Defs>
      <Path
        d="M24 2C16 4 9 6 3 10v13c0 14 9 24 21 29 12-5 21-15 21-29V10C39 6 32 4 24 2Z"
        fill="url(#shield)"
      />
      <Path
        d="M24 2C16 4 9 6 3 10v13c0 14 9 24 21 29-6-10-8-20-7-29 1-8 3-15 7-21Z"
        fill="#0EA660"
        opacity={0.35}
      />
      <Path
        d="M24 33C14 33 10 27 9 18c10 1 15 6 15 15Zm3-4c0-10 5-16 14-18-1 10-5 16-14 18Z"
        fill="#F4FFF6"
      />
      <Path
        d="M24 41c0-8 2-14 9-21M24 35c-1-4-4-7-8-10"
        stroke="#F4FFF6"
        strokeWidth={1.7}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M18 26c1.7 1 3 2.8 4 4.2m8-5.8c1.1-2.5 3.8-5 6-6.8"
        stroke="#509D63"
        strokeWidth={1}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

export function GreetingArt({ afternoon }: { afternoon: boolean }) {
  const ui = useUiTheme();
  return (
    <Svg width={45} height={43} viewBox="0 0 48 46" accessible={false}>
      <Defs>
        <LinearGradient id="sun" x1="0%" y1="0%" x2="70%" y2="100%">
          <Stop offset="0%" stopColor="#FFE78C" />
          <Stop offset="100%" stopColor="#F8A52C" />
        </LinearGradient>
      </Defs>
      <Circle cx={24} cy={23} r={22} fill={ui.category('amber').surface} />
      {afternoon ? (
        <>
          <Circle cx={24} cy={23} r={9} fill="url(#sun)" />
          <Path
            d="M24 8v3m0 24v3M9 23h3m24 0h3M13 12l2 2m18 18 2 2m0-22-2 2M15 32l-2 2"
            fill="none"
            stroke="#E69124"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </>
      ) : (
        <>
          <Path d="M10 32a14 14 0 0 1 28 0Z" fill="url(#sun)" />
          <Path
            d="M24 9v4m-12 2 3 3m21-3-3 3M6 24l4 1m32-1-4 1"
            fill="none"
            stroke="#E69124"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
          <Path d="M3 35q10-7 20-3 13-5 22 3Z" fill="#E98121" />
        </>
      )}
    </Svg>
  );
}

export function HeaderLeaves() {
  const ui = useUiTheme();
  return (
    <View style={styles.headerLeaves} pointerEvents="none" accessible={false}>
      <Svg
        width="100%"
        height={135}
        viewBox="0 0 430 135"
        preserveAspectRatio="xMidYMin slice"
      >
        <Defs>
          <LinearGradient id="headerLeaf" x1="0%" y1="0%" x2="80%" y2="100%">
            <Stop offset="0%" stopColor={ui.primaryLight} />
            <Stop offset="100%" stopColor={ui.accent} />
          </LinearGradient>
        </Defs>
        <Path
          d="M0 17C34 33 43 63 40 87 14 75 0 56 0 17ZM0 52c30 4 47 24 52 48C22 95 8 80 0 52ZM433 26c-34 1-54 21-57 45 31-4 49-19 57-45ZM428 46c-22 13-27 34-24 55 19-11 28-29 24-55Z"
          fill="url(#headerLeaf)"
          opacity={0.36}
        />
        <Path
          d="M370-8c-26 13-45 25-64 55m37-37c-11 15-18 28-21 47"
          fill="none"
          stroke={ui.accent}
          strokeWidth={1.5}
          opacity={0.5}
        />
        <Path
          d="M355 0c-12 16-26 19-45 18 12-12 26-18 45-18Zm-18 15c-7 18-18 24-37 29 7-16 20-26 37-29Zm-12 18c3 15-5 28-23 41 0-17 8-33 23-41Zm39-33c1 15-6 29-23 38 0-15 9-30 23-38Z"
          fill="url(#headerLeaf)"
          opacity={0.58}
        />
      </Svg>
    </View>
  );
}

export function HeroLeaves() {
  const ui = useUiTheme();
  return (
    <View style={styles.heroLeaves} pointerEvents="none" accessible={false}>
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 210 179"
        preserveAspectRatio="xMaxYMax meet"
      >
        <Defs>
          <LinearGradient id="brightLeaf" x1="0%" y1="0%" x2="70%" y2="100%">
            <Stop offset="0%" stopColor={mix(ui.accent, '#FFFFFF', 0.32)} />
            <Stop offset="48%" stopColor={ui.accent} />
            <Stop offset="100%" stopColor={ui.heroStart} />
          </LinearGradient>
          <LinearGradient id="dimLeaf" x1="5%" y1="0%" x2="70%" y2="100%">
            <Stop offset="0%" stopColor={mix(ui.accent, ui.heroStart, 0.45)} />
            <Stop offset="100%" stopColor={ui.heroEnd} />
          </LinearGradient>
        </Defs>
        <Path
          d="M16 179C23 148 58 120 81 133c16 9 29 3 47-8 31-18 59-14 82-20v74Z"
          fill={ui.heroEnd}
          opacity={0.42}
        />
        <Path
          d="M97 179c-4-35-21-54-47-66m74 66c2-43 18-79 41-102m-39 102c-8-51-11-78-13-106m14 106c13-28 32-40 50-46"
          fill="none"
          stroke={ui.accent}
          strokeWidth={1.6}
          opacity={0.66}
        />
        <Path
          d="M81 157C52 156 27 145 6 122c33-5 59 9 75 35Zm51-11c19-25 42-37 76-36-17 27-41 39-76 36Zm19-36c10-29 30-43 59-50-11 31-33 47-59 50Zm-50 64c-23 3-41 0-56-12 22-8 40-2 56 12Z"
          fill="url(#dimLeaf)"
          opacity={0.77}
        />
        <Path
          d="M100 150c-43-4-68-26-88-56 47-1 75 22 88 56Zm18-39c-27-26-32-55-28-92 28 21 43 53 28 92Zm14 2c2-40 25-70 61-98-3 44-22 80-61 98Zm-10 44c-21-14-27-33-30-53 22 10 38 27 30 53Z"
          fill="url(#brightLeaf)"
        />
        <Path
          d="M27 101c27 10 52 27 73 49m-4-116c10 17 18 41 22 77m68-80c-18 25-36 49-54 82m-33 1c9 11 16 25 23 43"
          fill="none"
          stroke={ui.heroEnd}
          strokeWidth={1.05}
          opacity={0.46}
        />
      </Svg>
    </View>
  );
}

export function InsightLeaves() {
  const ui = useUiTheme();
  return (
    <View style={styles.insightLeaves} pointerEvents="none" accessible={false}>
      <Svg width="100%" height="100%" viewBox="0 0 115 84">
        <Path
          d="M0 83c31-21 35-8 55-18 24-15 45-5 60 19Z"
          fill={ui.primaryLight}
        />
        <Path
          d="M23 84c11-13 25-11 32-15 12-6 29 2 47 15Z"
          fill={mix(ui.primaryLight, ui.accent, 0.55)}
        />
        <Path
          d="M59 79c1-19 7-31 18-49M60 69C54 51 48 45 37 41"
          fill="none"
          stroke={ui.primary}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <Path
          d="M67 46c0-22 9-32 30-39-6 21-14 33-30 39Zm-12 7c-17 1-26-8-33-19 18-2 29 5 33 19Z"
          fill={ui.accent}
        />
        <Path
          d="M69 44c4-12 10-19 18-25M33 39c7 1 13 4 18 9"
          fill="none"
          stroke={ui.primary}
          strokeWidth={1}
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  headerLeaves: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 135,
  },
  heroLeaves: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: '49%',
    maxWidth: 280,
    height: '95%',
    opacity: 0.86,
  },
  insightLeaves: {
    position: 'absolute',
    right: 5,
    bottom: 0,
    width: 96,
    height: 72,
    opacity: 0.55,
  },
});
