export const paletteOptions = {
  emerald: {
    name: 'Emerald Nature',
    primary: '#1F7A4D',
    strong: '#145C38',
    light: '#E8F5EE',
    glow: '#72D1A1',
  },
  ocean: {
    name: 'Ocean Blue',
    primary: '#2563A9',
    strong: '#17477F',
    light: '#E2EFFB',
    glow: '#8DCBFF',
  },
  lavender: {
    name: 'Lavender',
    primary: '#8055B5',
    strong: '#593987',
    light: '#EEE5FA',
    glow: '#D0AEFF',
  },
  coral: {
    name: 'Sunset Coral',
    primary: '#C65E50',
    strong: '#963D35',
    light: '#FBE5DF',
    glow: '#FFB3A6',
  },
  amber: {
    name: 'Golden Amber',
    primary: '#B48125',
    strong: '#795512',
    light: '#FFF0D6',
    glow: '#F4CB78',
  },
  slate: {
    name: 'Midnight Slate',
    primary: '#46566E',
    strong: '#29384D',
    light: '#E6EAF0',
    glow: '#AEC8ED',
  },
  pastel: {
    name: 'Pastel Mix',
    primary: '#1F7A4D',
    strong: '#145C38',
    light: '#E8F5EE',
    glow: '#83D9AA',
  },
} as const;
export type PaletteId = keyof typeof paletteOptions;
export type AppearanceMode = 'light' | 'dark' | 'system';
export type ThemeArea = 'shared' | 'dashboard' | 'usage';
export type AppearancePreferences = {
  appearanceMode: AppearanceMode;
  dashboardTheme: PaletteId;
  usageTheme: PaletteId;
};
export const defaultAppearance: AppearancePreferences = {
  appearanceMode: 'light',
  dashboardTheme: 'emerald',
  usageTheme: 'pastel',
};

export function normaliseAppearance(
  values?: Partial<Record<keyof AppearancePreferences, unknown>>,
): AppearancePreferences {
  const palette = (value: unknown, fallback: PaletteId) =>
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(paletteOptions, value)
      ? (value as PaletteId)
      : fallback;
  return {
    appearanceMode:
      values?.appearanceMode === 'dark' || values?.appearanceMode === 'system'
        ? values.appearanceMode
        : 'light',
    dashboardTheme: palette(
      values?.dashboardTheme,
      defaultAppearance.dashboardTheme,
    ),
    usageTheme: palette(values?.usageTheme, defaultAppearance.usageTheme),
  };
}

export const categoryLanes = {
  mint: ['#DDF5E8', '#176446', '#83D8B0'],
  blue: ['#E1F0FC', '#235A91', '#92C9FC'],
  violet: ['#F0E7FA', '#624492', '#CFB1F6'],
  rose: ['#FBE7E6', '#913D55', '#F3ADB3'],
  amber: ['#FFF0D7', '#795512', '#F7CD80'],
  teal: ['#DBF2F2', '#17636A', '#8DD7DD'],
} as const;
export type Category = keyof typeof categoryLanes;
type RGB = [number, number, number];
const rgb = (hex: string): RGB =>
  [1, 3, 5].map(index =>
    Number.parseInt(hex.slice(index, index + 2), 16),
  ) as RGB;
export function mix(from: string, to: string, strength: number) {
  const b = rgb(to);
  return (
    '#' +
    rgb(from)
      .map((value, index) =>
        Math.round(value * (1 - strength) + b[index] * strength)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

type PaintRole = 'text' | 'surface' | 'border' | 'graphic' | 'accent';
const status = {
  '#d9534f': 'error',
  '#d99a2b': 'warning',
  '#2e8b57': 'success',
  '#dc3545': 'error',
  '#b42318': 'error',
} as const;

function describe(value: string) {
  const raw = /^#[a-f0-9]{3}$/i.test(value)
    ? '#' + [...value.slice(1)].map(char => char.repeat(2)).join('')
    : value;
  const names: Record<string, string> = {
    white: '#ffffff',
    black: '#000000',
    red: '#ff0000',
  };
  const hex = names[raw] ?? raw;
  if (!/^#[a-f0-9]{6}$/i.test(hex)) return null;
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    const rotation =
      max === r
        ? (g - b) / delta
        : max === g
        ? 2 + (b - r) / delta
        : 4 + (r - g) / delta;
    hue = (rotation * 60 + 360) % 360;
  }
  return { hex: hex.toLowerCase(), hue, delta, lightness: (max + min) / 2 };
}

export function resolveTheme(
  palette: PaletteId,
  dark: boolean,
  area: ThemeArea,
) {
  const choice = paletteOptions[palette];
  const background = dark
    ? '#101820'
    : area === 'dashboard'
    ? '#F4F9F6'
    : '#F8FBF9';
  const surface = dark ? '#19242E' : '#FCFEFC';
  const elevated = dark ? '#23313D' : '#FFFFFF';
  const border = dark ? '#34434D' : '#DCE9E1';
  const primary = dark ? choice.glow : choice.strong;
  const tint = dark ? mix(surface, choice.glow, 0.16) : choice.light;
  const text = dark ? '#F1F5F4' : '#101F25';
  const secondary = dark ? '#B5C3C8' : '#4A605B';
  const semantic = dark
    ? {
        success: '#9FE3B9',
        warning: '#F8D283',
        error: '#FFB4AB',
        information: '#A9D3FF',
      }
    : {
        success: '#226046',
        warning: '#795512',
        error: '#922F36',
        information: '#17477F',
      };
  const category = (key: Category) => {
    const [wash, ink, glow] = categoryLanes[key];
    const decorative =
      palette === 'emerald' || palette === 'pastel'
        ? wash
        : mix(wash, choice.light, 0.58);
    const darkWash = mix(
      surface,
      palette === 'emerald' || palette === 'pastel'
        ? glow
        : mix(glow, choice.glow, 0.4),
      0.13,
    );
    return {
      surface: dark ? darkWash : decorative,
      edge: dark ? mix(darkWash, glow, 0.25) : mix(decorative, ink, 0.12),
      ink: dark ? glow : ink,
      graph: dark ? glow : mix(wash, ink, 0.4),
    };
  };

  function paint<T>(value: T, role: PaintRole): T {
    if (typeof value !== 'string') return value;
    const color = describe(value);
    if (!color) return value;
    const { hex, hue, delta, lightness } = color;
    const green = hue >= 118 && hue < 172 && delta > 14;
    const lane: Category =
      hue >= 172 && hue < 192
        ? 'teal'
        : hue >= 192 && hue < 251
        ? 'blue'
        : hue >= 251 && hue < 300
        ? 'violet'
        : hue >= 300 || hue < 15
        ? 'rose'
        : hue < 75
        ? 'amber'
        : 'mint';
    const semanticKey = status[hex as keyof typeof status];
    const next = (() => {
      if (role === 'accent')
        return semanticKey
          ? semantic[semanticKey]
          : green
          ? primary
          : dark && lightness < 148
          ? category(lane).ink
          : value;
      if (!dark) {
        if (
          palette === 'emerald' ||
          palette === 'pastel' ||
          !green ||
          semanticKey
        )
          return value;
        if (role === 'border')
          return lightness > 177
            ? mix(tint, choice.primary, 0.2)
            : choice.primary;
        if (role === 'surface')
          return lightness > 174
            ? mix(tint, '#FFFFFF', lightness > 225 ? 0.3 : 0)
            : choice.strong;
        return choice.strong;
      }
      if (role === 'surface') {
        if (lightness >= 218 && delta < 13)
          return hex === '#f4f9f6' || hex === '#f8fbf9' ? background : surface;
        if (lightness >= 158)
          return green ? tint : delta > 15 ? category(lane).surface : elevated;
        if (green) return mix(background, choice.strong, 0.58);
        return delta > 20
          ? mix(background, category(lane).ink, 0.2)
          : mix(background, elevated, 0.65);
      }
      if (role === 'border')
        return green
          ? mix(border, choice.glow, 0.25)
          : delta > 16
          ? category(lane).edge
          : border;
      if (role === 'text') {
        if (semanticKey) return semantic[semanticKey];
        if (lightness >= 209) return delta < 14 ? text : category(lane).ink;
        if (delta <= 28) return lightness < 55 ? text : secondary;
        return green ? primary : category(lane).ink;
      }
      if (semanticKey) return semantic[semanticKey];
      if (delta <= 15) return lightness > 170 ? text : secondary;
      return green ? primary : category(lane).graph;
    })();
    return next as T;
  }

  return {
    area,
    palette,
    dark,
    primary,
    primaryDark: choice.strong,
    primaryLight: tint,
    accent: choice.glow,
    heroStart: dark
      ? mix(background, choice.strong, 0.8)
      : palette === 'emerald' || palette === 'pastel'
      ? '#0B824B'
      : choice.strong,
    heroEnd: dark
      ? mix(background, choice.strong, 0.34)
      : mix('#102A29', choice.strong, 0.63),
    background,
    surface,
    elevated,
    secondarySurface: dark ? elevated : '#EFF6F1',
    text,
    secondary,
    muted: dark ? '#A8B7BD' : '#566D63',
    onAccent: '#FFFFFF',
    border,
    divider: dark ? '#2C3B46' : '#E8EFEB',
    input: elevated,
    inputBorder: border,
    selected: tint,
    pressed: dark ? '#2E4050' : '#EDF5EF',
    disabled: dark ? '#4D5D64' : '#ADBDB5',
    chartGrid: dark ? '#3C4C56' : '#DAE8E0',
    chartLabel: secondary,
    chartSeries: primary,
    tooltip: elevated,
    tabBackground: surface,
    tabActive: primary,
    tabInactive: secondary,
    modalBackground: surface,
    skeleton: dark ? '#2C3A45' : '#E7F1E9',
    semantic,
    category,
    paint,
  };
}

export type UiTheme = ReturnType<typeof resolveTheme>;
