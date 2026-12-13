/**
 * @format
 */

import React from 'react';
import {AccessibilityInfo} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

test('renders correctly', async () => {
  const reduceMotion = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  let screen: ReactTestRenderer.ReactTestRenderer | undefined;
  try {
    await ReactTestRenderer.act(() => {
      screen = ReactTestRenderer.create(<App />);
    });
  } finally {
    await ReactTestRenderer.act(() => screen?.unmount());
    reduceMotion.mockRestore();
  }
});
