import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import colors from '../../theme/colors';
import typography from '../../theme/typography';

export function CognitiveGuardMark({size = 68}: {size?: number}) {
  const innerSize = size * 48 / 68;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.outer, {width: size, height: size, borderRadius: size / 2}]}>
      <View style={[styles.inner, {width: innerSize, height: innerSize, borderRadius: innerSize / 2}]}>
        <Text allowFontScaling={false} style={[styles.letter, {fontSize: size * 25 / 68}]}>
          C
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letter: {
    color: colors.textWhite,
    fontWeight: typography.fontWeight.bold,
  },
});
