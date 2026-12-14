import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useUiTheme } from '../../theme/ThemeProvider';

export function CognitiveGuardMark({ size = 68 }: { size?: number }) {
  const ui = useUiTheme('shared');
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        styles.outer,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: ui.primaryLight,
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="18 18 72 72" accessible={false}>
        <Path
          d="M54 25 C45 30 35 33 28 35 L28 51 C28 66 38 77 54 83 C70 77 80 66 80 51 L80 35 C73 33 63 30 54 25 Z"
          fill="#145C38"
        />
        <Path
          d="M53 61 C40 61 36 53 35 44 C46 45 54 52 54 59 C55 47 62 39 73 37 C72 49 66 56 57 58 C55 62 55 67 55 72 L52 72 C52 67 52 65 53 61 Z"
          fill="#E9FAEF"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
