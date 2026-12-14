import React, { createContext, useContext, useMemo } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import { resolveTheme } from './appearance';
import type { AppearancePreferences, ThemeArea, UiTheme } from './appearance';
import { usePreferences } from '../services/preferences/PreferencesProvider';

const themes = createContext<Record<ThemeArea, UiTheme>>({
  shared: resolveTheme('emerald', false, 'shared'),
  dashboard: resolveTheme('emerald', false, 'dashboard'),
  usage: resolveTheme('pastel', false, 'usage'),
});
const areaContext = createContext<ThemeArea>('shared');

export function effectiveDark(
  mode: AppearancePreferences['appearanceMode'],
  scheme: string | null | undefined,
): boolean {
  return mode === 'dark' || (mode === 'system' && scheme === 'dark');
}

export function ThemeProvider({ children }: React.PropsWithChildren) {
  const scheme = useColorScheme();
  const { preferences } = usePreferences();
  const dark = effectiveDark(preferences.appearanceMode, scheme);
  const shared = useMemo(() => resolveTheme('emerald', dark, 'shared'), [dark]);
  const dashboard = useMemo(
    () => resolveTheme(preferences.dashboardTheme, dark, 'dashboard'),
    [dark, preferences.dashboardTheme],
  );
  const usage = useMemo(
    () => resolveTheme(preferences.usageTheme, dark, 'usage'),
    [dark, preferences.usageTheme],
  );
  const value = useMemo(
    () => ({ shared, dashboard, usage }),
    [shared, dashboard, usage],
  );
  return <themes.Provider value={value}>{children}</themes.Provider>;
}

export function ThemeAreaProvider({
  area,
  children,
}: React.PropsWithChildren<{ area: ThemeArea }>) {
  return <areaContext.Provider value={area}>{children}</areaContext.Provider>;
}

export function useUiTheme(area?: ThemeArea): UiTheme {
  const current = useContext(areaContext);
  return useContext(themes)[area ?? current];
}

const colorRoles: Record<string, 'text' | 'surface' | 'border' | 'graphic'> = {
  color: 'text',
  backgroundColor: 'surface',
  borderColor: 'border',
  borderTopColor: 'border',
  borderRightColor: 'border',
  borderBottomColor: 'border',
  borderLeftColor: 'border',
  textDecorationColor: 'text',
  tintColor: 'graphic',
};
const styleCache = new WeakMap<UiTheme, WeakMap<object, object>>();

/** Resolve colour roles in presentation styles, while leaving layout and typography untouched. */
export function themedStyles<T extends object>(source: T, theme: UiTheme): T {
  let cache = styleCache.get(theme);
  if (!cache) {
    cache = new WeakMap();
    styleCache.set(theme, cache);
  }
  const previous = cache.get(source);
  if (previous) return previous as T;
  const result = Object.fromEntries(
    Object.entries(source).map(([name, token]) => {
      const shape = StyleSheet.flatten(token);
      if (!shape || typeof shape !== 'object') return [name, token];
      const values = Object.entries(shape).map(([property, value]) => {
        const role = colorRoles[property];
        if (!role) return [property, value];
        if (
          property === 'backgroundColor' &&
          theme.area === 'usage' &&
          theme.palette === 'pastel' &&
          typeof value === 'string' &&
          /^(?:#(?:F1F7F3|E4F0E8|E8F5EE|EDF5EF|F4F9F6|F7FAF8|F3F8F5))$/i.test(
            value,
          )
        ) {
          const category = /night|long|time|peak/i.test(name)
            ? 'amber'
            : /session|visit/i.test(name)
            ? 'violet'
            : /pattern|alert|check/i.test(name)
            ? 'rose'
            : /hour|chart|comparison/i.test(name)
            ? 'blue'
            : /switch|edge|connection/i.test(name)
            ? 'teal'
            : null;
          if (category) return [property, theme.category(category).surface];
        }
        return [property, theme.paint(value, role)];
      });
      return [name, Object.fromEntries(values)];
    }),
  );
  cache.set(source, result);
  return result as T;
}

export function useThemedStyles<T extends object>(source: T): T {
  return themedStyles(source, useUiTheme());
}
