import { paletteOptions } from '../../theme/appearance';
import { formatLocalDate } from '../usage/usageHistoryService';
import { shiftLocalDate } from '../usage/usageComparisonService';

export const reportThemes = {
  ...paletteOptions,
  monochrome: {
    name: 'Black & White',
    primary: '#333333',
    strong: '#101010',
    light: '#F2F2F2',
    glow: '#B0B0B0',
  },
} as const;
export type ReportTheme = keyof typeof reportThemes;
export const defaultReportTheme: ReportTheme = 'emerald';
export const resolveReportTheme = (value: unknown): ReportTheme =>
  typeof value === 'string' && Object.hasOwn(reportThemes, value)
    ? (value as ReportTheme)
    : defaultReportTheme;

export type ReportType = 'personal' | 'detailed';
export const defaultReportAnonymisation = false;
export const reportIconPrefix = 'data:image/png;base64,';
export const maxReportIconChars = 65_536;
export type ReportPeriod = 'today' | 'week' | 'month' | 'custom';
export type Dates = { startDate: string; endDate: string };
export const sections = {
  usage: 'Usage and apps',
  sessions: 'Sessions and continuous use',
  temporal: 'Hourly and night-time use',
  behaviour: 'Behaviour patterns',
  switching: 'App switching',
  connections: 'Complete connection table',
  comparisons: 'Historical comparisons',
  recommendations: 'Recommendations',
} as const;
export type ReportSection = keyof typeof sections;
export const sectionIds = Object.keys(sections) as ReportSection[];
export const personalSections: ReportSection[] = [
  'usage',
  'behaviour',
  'comparisons',
  'recommendations',
];
export type ReportConfiguration = {
  type: ReportType;
  theme: ReportTheme;
  sections: readonly ReportSection[];
  anonymise: boolean;
  profileName?: string;
};

export const reportLimit = 30;
export const comparisonLookbackLimit = 61;
export const reportNotice =
  'This report describes recorded smartphone usage patterns. It is intended for personal awareness and evidence-informed wellbeing discussions. It is not a clinical assessment, addiction diagnosis or substitute for professional advice.';

export function presetDates(
  period: Exclude<ReportPeriod, 'custom'>,
  now = new Date(),
): Dates {
  return {
    startDate: formatLocalDate(
      shiftLocalDate(
        now,
        period === 'today' ? 0 : period === 'week' ? -6 : -29,
      ),
    ),
    endDate: formatLocalDate(now),
  };
}
export const shiftDate = (date: string, days: number) =>
  formatLocalDate(shiftLocalDate(new Date(`${date}T12:00:00`), days));

export function validateDates(
  range: Dates,
  earlierStart?: string,
  now = new Date(),
) {
  const valid = (date: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(date) && shiftDate(date, 0) === date;
  if (
    !valid(range.startDate) ||
    !valid(range.endDate) ||
    range.startDate > range.endDate
  )
    throw new Error('Enter valid start and end dates in YYYY-MM-DD order.');
  if (range.endDate > formatLocalDate(now))
    throw new Error('Reports cannot include future dates.');
  let days = 1;
  while (
    days <= reportLimit &&
    shiftDate(range.startDate, days - 1) < range.endDate
  )
    days++;
  if (days > reportLimit)
    throw new Error('Select a maximum of 30 local dates.');
  if (
    earlierStart &&
    (!valid(earlierStart) ||
      shiftDate(earlierStart, days - 1) >= range.startDate)
  )
    throw new Error(
      'Choose an earlier comparison start so the two periods do not overlap.',
    );
  if (
    earlierStart &&
    earlierStart < shiftDate(range.endDate, -comparisonLookbackLimit)
  )
    throw new Error(
      'Choose a comparison within 62 local dates of the report end.',
    );
  return {
    days,
    earlierStart: earlierStart || shiftDate(range.startDate, -days),
  };
}

export function freezeReport<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeReport);
    Object.freeze(value);
  }
  return value;
}

export type ChartValue = {
  label: string;
  value: number | null;
  state?: string;
};
export type ReportBlock =
  | { kind: 'note'; title: string; text: string }
  | { kind: 'table'; title: string; headers: string[]; rows: string[][] }
  | {
      kind: 'bars';
      title: string;
      values: ChartValue[];
      unit: 'duration' | 'count';
    }
  | {
      kind: 'heatmap';
      title: string;
      rows: {
        label: string;
        values: Array<{ value: number; state: string }>;
      }[];
    }
  | {
      kind: 'network';
      title: string;
      nodes: { label: string; x: number; y: number; icon?: string }[];
      edges: {
        from: number;
        to: number;
        weight: number;
        aToB: number;
        bToA: number;
        width: number;
        control: { x: number; y: number };
        label: { x: number; y: number };
      }[];
      width: number;
      height: number;
    };

export type ReportDocument = {
  schema: 1;
  appVersion: string;
  generatedAt: number;
  snapshotAt: number;
  zone: string;
  dates: Dates;
  title: string;
  coverage: string;
  privacy: string;
  appIdentity: 'named' | 'anonymous';
  profileName?: string;
  theme: {
    id: ReportTheme;
    version: 1;
    primary: string;
    strong: string;
    light: string;
    glow: string;
  };
  blocks: ReportBlock[];
};
