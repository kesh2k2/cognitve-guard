
import React from 'react';
import {Animated, StyleSheet, View} from 'react-native';
import Svg, {
  Circle,
  Path,
  Defs,
  LinearGradient,
  Stop,
} from 'react-native-svg';

import colors from '../../theme/colors';

type Props = {
  welcome: boolean;
  blend?: Animated.Value;
};

export function StartupEmblem({welcome, blend}: Props) {
  if (!blend) return <EmblemIcon welcome={welcome} />;

  return (
    <View>
      <Animated.View style={{opacity: Animated.subtract(1, blend)}}>
        <EmblemIcon welcome={false} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, {opacity: blend}]}>
        <EmblemIcon welcome />
      </Animated.View>
    </View>
  );
}

function EmblemIcon({welcome}: {welcome: boolean}) {
  return (
    <Svg width={112} height={112} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient
          id="emblemBackground"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%">
          <Stop offset="0%" stopColor="#F0FAF4" />
          <Stop offset="100%" stopColor="#D9EFE2" />
        </LinearGradient>

        <LinearGradient
          id="emblemGreen"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%">
          <Stop offset="0%" stopColor="#38A169" />
          <Stop offset="100%" stopColor="#145C38" />
        </LinearGradient>
      </Defs>

      <Circle
        cx={50}
        cy={50}
        r={48}
        fill="url(#emblemBackground)"
      />

      <Circle
        cx={50}
        cy={50}
        r={47}
        fill="none"
        stroke="#CDE8D8"
        strokeWidth={1}
      />

      {welcome ? (
        <>
          <Circle
            cx={50}
            cy={50}
            r={36}
            fill="none"
            stroke="#8CCFA7"
            strokeWidth={1.2}
            strokeDasharray="4 5"
            strokeLinecap="round"
          />

          <Path
            d="M50 74
               C44 68 20 52 20 37
               C20 23 39 19 50 35
               C61 19 80 23 80 37
               C80 52 56 68 50 74Z"
            fill="url(#emblemGreen)"
          />

          <Path
            d="M23 49
               H37
               L43 38
               L51 60
               L58 49
               H77"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <Path
            d="M50 16
               L77 28
               V49
               C77 66 65 77 50 85
               C35 77 23 66 23 49
               V28
               L50 16Z"
            fill="url(#emblemGreen)"
          />

          <Path
            d="M36 49L46 59L65 39"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          <Path
            d="M30 32L50 23L70 32"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity={0.18}
            strokeWidth={1.5}
            strokeLinecap="round"
          />
        </>
      )}
    </Svg>
  );
}

export function StartupReadyIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 20 20">
      <Circle
        cx={10}
        cy={10}
        r={9}
        fill="#E4F3E9"
      />

      <Circle
        cx={10}
        cy={10}
        r={8}
        fill="none"
        stroke={colors.primary}
        strokeWidth={1.3}
      />

      <Path
        d="M6 10L8.7 12.7L14 7.3"
        fill="none"
        stroke={colors.primary}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
