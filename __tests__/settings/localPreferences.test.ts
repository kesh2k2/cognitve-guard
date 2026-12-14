import {defaultProfile, normalizeProfile, preferredDuration} from '../../src/services/preferences/localPreferences';

test('validates bounds, trims fields and supports a generic greeting without a name', () => {
  expect(normalizeProfile({displayName: ' Alex ', occupation: ' Designer ', avatar: 'sun'}))
    .toEqual({displayName: 'Alex', occupation: 'Designer', avatar: 'sun'});
  expect(normalizeProfile({displayName: '  ', occupation: ' ', avatar: 'leaf'})).toEqual(defaultProfile);
  expect(() => normalizeProfile({...defaultProfile, displayName: 'a'.repeat(37)})).toThrow();
  expect(() => normalizeProfile({...defaultProfile, occupation: 'Work\nHome'})).toThrow();
});

test('renders both saved duration styles and keeps short activity distinct from zero', () => {
  expect(preferredDuration(3_672_000, {durationStyle: 'compact', showSeconds: true})).toBe('1h 1m 12s');
  expect(preferredDuration(3_672_000, {durationStyle: 'words', showSeconds: false})).toBe('1 hour 1 minute');
  expect(preferredDuration(5_000, {durationStyle: 'words', showSeconds: false})).toBe('Less than 1 minute');
  expect(preferredDuration(0, {durationStyle: 'words', showSeconds: false})).toBe('0 minutes');
});
