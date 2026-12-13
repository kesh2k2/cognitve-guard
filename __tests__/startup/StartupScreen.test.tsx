import React from 'react';
import {AccessibilityInfo, Animated, Text} from 'react-native';
import {act, create} from 'react-test-renderer';
import type {ReactTestRenderer} from 'react-test-renderer';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import StartupScreen from '../../src/screens/startup/StartupScreen';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  Stop: 'Stop',
  Rect: 'Rect',
}));

const initialMetrics = {
  frame: {x: 0, y: 0, width: 400, height: 800},
  insets: {top: 0, right: 0, bottom: 0, left: 0},
};

function fakeAnimation() {
  return {
    start: jest.fn<ReturnType<Animated.CompositeAnimation['start']>, Parameters<Animated.CompositeAnimation['start']>>(),
    stop: jest.fn(),
    reset: jest.fn(),
  };
}

let screen: ReactTestRenderer | undefined;
const finished = jest.fn();
const retry = jest.fn();

async function render(ready: boolean) {
  const element = (
    <SafeAreaProvider initialMetrics={initialMetrics}>
      <StartupScreen mode="launch" status={ready ? 'returning' : 'checking'} ready={ready}
        onFinished={finished} onRetry={retry} />
    </SafeAreaProvider>
  );
  await act(async () => {
    if (screen) screen.update(element);
    else screen = create(element);
  });
}

beforeEach(() => {
  finished.mockClear();
  jest.useFakeTimers({doNotFake: ['nextTick', 'setImmediate']});
});

afterEach(async () => {
  await act(async () => screen?.unmount());
  screen = undefined;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('renders the shield loading panel followed by the welcome panel, then fades once', async () => {
  const entrance = fakeAnimation();
  const pulse = fakeAnimation();
  const welcome = fakeAnimation();
  const exit = fakeAnimation();
  const loop = fakeAnimation();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  const timing = jest.spyOn(Animated, 'timing')
    .mockImplementation((_, options) => {
      if (options.duration === 580 || options.duration === 1400) return entrance;
      if (options.duration === 1600) return welcome;
      if (options.duration === 800) return exit;
      return pulse;
    });
  jest.spyOn(Animated, 'loop').mockReturnValue(loop);

  await render(false);
  expect(screen!.root.findAllByType(Text).map(node => node.props.children))
    .toContain('Preparing your experience…');
  expect(loop.start).toHaveBeenCalledTimes(2);
  await render(true);
  expect(finished).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(3500); });
  expect(screen!.root.findAllByType(Text).map(node => node.props.children)).not.toContain('Welcome back!');
  await act(async () => { jest.advanceTimersByTime(800); });
  expect(screen!.root.findAllByType(Text).map(node => node.props.children))
    .toEqual(expect.arrayContaining(['Welcome back!', 'A healthier digital life starts with awareness.', "You're ready to go"]));
  expect(exit.start).not.toHaveBeenCalled();
  await act(async () => welcome.start.mock.calls[0][0]?.({finished: true}));
  expect(timing.mock.calls.every(([, options]) => options.useNativeDriver)).toBe(true);
  expect(timing).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({delay: 1600, duration: 800}));
  expect(exit.start).toHaveBeenCalledTimes(1);
  await act(async () => {
    exit.start.mock.calls[0][0]?.({finished: true});
    exit.start.mock.calls[0][0]?.({finished: true});
  });
  expect(finished).toHaveBeenCalledTimes(1);
});

test('keeps the returning-user welcome static when reduced motion is enabled', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const timing = jest.spyOn(Animated, 'timing');
  await render(true);
  const text = screen!.root.findAllByType(Text).map(node => node.props.children);
  expect(text).toContain('Welcome back!');
  expect(timing).not.toHaveBeenCalled();
  expect(finished).toHaveBeenCalledTimes(1);
});

test('unmount stops both animations and discards callbacks and timeouts from the retired screen', async () => {
  const entrance = fakeAnimation();
  const loop = fakeAnimation();
  const remove = jest.fn();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({remove});
  jest.spyOn(Animated, 'timing').mockReturnValueOnce(entrance).mockReturnValueOnce(fakeAnimation());
  jest.spyOn(Animated, 'loop').mockReturnValue(loop);

  await render(false);
  await act(async () => screen?.unmount());
  screen = undefined;
  expect(entrance.stop).toHaveBeenCalledTimes(1);
  expect(loop.stop).toHaveBeenCalledTimes(2);
  expect(remove).toHaveBeenCalledTimes(1);
  await act(async () => {
    entrance.start.mock.calls[0][0]?.({finished: true});
    jest.advanceTimersByTime(10_000);
  });
  expect(finished).not.toHaveBeenCalled();
});

test('falls back to a static handoff if the platform motion preference never returns', async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockReturnValue(new Promise(() => {}));
  const timing = jest.spyOn(Animated, 'timing');
  await render(true);
  expect(finished).not.toHaveBeenCalled();
  await act(async () => { jest.advanceTimersByTime(250); });
  expect(finished).toHaveBeenCalledTimes(1);
  expect(timing).not.toHaveBeenCalled();
});
