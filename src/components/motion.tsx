import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  LayoutAnimation,
} from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

const ReducedMotion = createContext(true);

export function MotionProvider({ children }: React.PropsWithChildren) {
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    let receivedChange = false;
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => {
        receivedChange = true;
        setReduceMotion(value);
      },
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .then(value => {
        if (active && !receivedChange) setReduceMotion(value);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  return (
    <ReducedMotion.Provider value={reduceMotion}>
      {children}
    </ReducedMotion.Provider>
  );
}

export function useReducedMotion() {
  return useContext(ReducedMotion);
}

export function useGentleLayout() {
  const reduceMotion = useReducedMotion();
  return () => {
    if (!reduceMotion)
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  };
}

export function MotionEntrance({
  children,
  delay = 0,
  revision,
  distance = 6,
  style,
  animateInitial = true,
  decorative = false,
}: React.PropsWithChildren<{
  delay?: number;
  revision?: string;
  distance?: number;
  style?: StyleProp<ViewStyle>;
  animateInitial?: boolean;
  decorative?: boolean;
}>) {
  const reduceMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(1)).current;
  const previous = useRef<{ revision?: string } | null>(
    animateInitial ? null : { revision },
  );
  useEffect(() => {
    const shouldAnimate =
      !previous.current || previous.current.revision !== revision;
    previous.current = { revision };
    if (reduceMotion || !shouldAnimate) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      delay,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [delay, progress, reduceMotion, revision]);
  return (
    <Animated.View
      pointerEvents={decorative ? 'none' : undefined}
      importantForAccessibility={decorative ? 'no-hide-descendants' : 'auto'}
      style={[
        style,
        !reduceMotion && {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [distance, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
