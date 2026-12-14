import theme from '../../theme/theme';

export const dashboardColors = {
  background: '#F4F9F6',
  paper: '#FCFEFC',
  ink: '#101F25',
  secondary: '#4A605B',
  emerald: '#087543',
  darkGreen: '#05492F',
  edge: '#E0EBE4',
  track: '#E4EDE8',
};

export const dashboardSurface = {
  backgroundColor: dashboardColors.paper,
  borderColor: dashboardColors.edge,
  borderWidth: 1,
  borderRadius: 20,
  ...theme.shadows.small,
};

export const dashboardTints = {
  blue: {
    start: '#F2FAFF',
    end: '#E0F2FB',
    icon: '#0767A4',
    badge: '#C1E8FA',
    border: '#D9EDF4',
  },
  violet: {
    start: '#F8F5FF',
    end: '#ECE6FA',
    icon: '#6340BD',
    badge: '#E3D7FA',
    border: '#EBE3F8',
  },
  rose: {
    start: '#FFF6F8',
    end: '#FCE7EF',
    icon: '#B32F57',
    badge: '#FAD4E4',
    border: '#F7E2E9',
  },
  amber: {
    start: '#FFFCF2',
    end: '#FBF2DF',
    icon: '#9A5100',
    badge: '#FAE9C4',
    border: '#F2E9D7',
  },
  mint: {
    start: '#F3FEF7',
    end: '#E2F7EA',
    icon: '#087543',
    badge: '#D1F0DB',
    border: '#DBEEE2',
  },
};
