import React from 'react';
import Svg, { Path } from 'react-native-svg';

const paths = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9v11h4v-6h5v6h4V9',
  chart:
    'M3 20v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5zM10 20V9a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v11zM17 20V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v16z',
  shield:
    'M12 22s8-3.6 8-11V6c-3.3 0-6-1.2-8-3-2 1.8-4.7 3-8 3v5c0 7.4 8 11 8 11ZM12 8v4m0 3h.01',
  calendar:
    'M3 9h18M7 3v4m10-4v4M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm4 10 2 2 4-4',
  lock: 'M6 11h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2Zm2 0V7a4 4 0 0 1 8 0v4m-4 4v2',
  phone:
    'M8 2.8h8a2.6 2.6 0 0 1 2.6 2.6v13.2a2.6 2.6 0 0 1-2.6 2.6H8a2.6 2.6 0 0 1-2.6-2.6V5.4A2.6 2.6 0 0 1 8 2.8ZM11 18h2',
  moon: 'M20.5 15.3A8.6 8.6 0 0 1 9 3.6a9 9 0 1 0 11.5 11.7ZM17 3v4m-2-2h4m2 4v2m-1-1h2',
  sessions: 'M3 3.5h7v7H3zM14 3.5h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  returns:
    'M20 5v5h-5M4 19v-5h5m-4.6-4A8 8 0 0 1 18 6l2 4M4 14l2 4a8 8 0 0 0 13.6-4M12 9v3l2 1',
  brain:
    'M12 5a3 3 0 0 0-5.8-1.1A3.8 3.8 0 0 0 3 9a3.8 3.8 0 0 0 .2 6.7 3.6 3.6 0 0 0 4 4A2.6 2.6 0 0 0 12 18V5Zm0 0a3 3 0 0 1 5.8-1.1A3.8 3.8 0 0 1 21 9a3.8 3.8 0 0 1-.2 6.7 3.6 3.6 0 0 1-4 4A2.6 2.6 0 0 1 12 18M7 8c0 2 1 2.8 2 3m-3 4c1-1 2-1 3-1m8-6c0 2-1 2.8-2 3m3 4c-1-1-2-1-3-1',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4.5V12l3 1.8',
  hourglass:
    'M6 3h12M6 21h12m-1-18v3a4 4 0 0 1-1.2 2.8L12 12 8.2 8.8A4 4 0 0 1 7 6V3m10 18v-3a4 4 0 0 0-1.2-2.8L12 12l-3.8 3.2A4 4 0 0 0 7 18v3',
  repeat:
    'M20.5 5v5h-5m-12 9v-5h5m-5-4a8.5 8.5 0 0 1 15-3l2 3m-17 4 2 3a8.5 8.5 0 0 0 15-3',
  layers:
    'm12 2.7 9.4 5.5L12 14 2.6 8.2 12 2.7Zm-9.4 10L12 18.4l9.4-5.7m-18.8 4.5L12 23l9.4-5.8',
  bulb: 'M9 18h6m-5 3h4m-5-3c0-2.6-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5.4-4 8',
  bolt: 'M13.5 2 4 14h6l-.5 8L20 9h-6l.5-7Z',
  report: 'M5 3h9l5 5v13H5zM14 3v6h5M8.5 12h7m-7 4h7',
  arrow: 'M3.5 12h16m-6-6 6 6-6 6',
  chevron: 'm9 5 7 7-7 7',
  up: 'm4 17 6-6 4 3 6-8m-5 0h5v5',
  down: 'm4 7 6 6 4-3 6 8m-5 0h5v-5',
  minus: 'M5 12h14',
  alert: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5v4m0 4h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 8v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1',
  settings: 'M10 3h4l.7 2.4 2 .9 2.3-.8 2 3.4-1.6 1.9v2.4l1.6 1.9-2 3.4-2.3-.8-2 .9-.7 2.4h-4l-.7-2.4-2-.9-2.3.8-2-3.4 1.6-1.9v-2.4L3 8.9l2-3.4 2.3.8 2-.9zM12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z',
  leaf: 'M5 19c1-9 8-13 15-14 0 8-4 15-11 15zm0 1 10-10',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-14v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
} as const;

export type LineIconName = keyof typeof paths;

export default function LineIcon({
  name,
  color,
  size = 22,
  filled = false,
}: {
  name: LineIconName;
  color: string;
  size?: number;
  filled?: boolean;
}) {
  const filledHome = name === 'home' && filled;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        d={
          filledHome
            ? 'm2 10 9.4-7.8a1 1 0 0 1 1.2 0L22 10v1.2h-3V21h-5v-6h-4v6H5v-9.8H2z'
            : paths[name]
        }
        fill={filledHome || (name === 'chart' && filled) ? color : 'none'}
        stroke={filledHome ? 'none' : color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
