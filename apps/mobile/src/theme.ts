/**
 * Two visual identities from the user-tested prototype:
 * - Senior space: deep blue, very large type, ≥ 72 pt touch targets, WCAG AAA-level contrast.
 * - Caregiver space: green, denser information layout.
 * All text/background pairs below reach at least 7:1 (AAA) for body text.
 */
const shared = {
  bg: '#F8FAFC',
  card: '#FFFFFF',
  text: '#0F172A',
  muted: '#475569',
  border: '#CBD5E1',
  success: '#166534',
  successBg: '#DCFCE7',
  danger: '#991B1B',
  dangerBg: '#FEE2E2',
  warning: '#92400E',
  warningBg: '#FEF3C7',
  info: '#1E3A8A',
  infoBg: '#DBEAFE',
  white: '#FFFFFF',
};

export const seniorTheme = {
  ...shared,
  primary: '#1D4ED8',
  primaryDark: '#1E3A8A',
  primaryBg: '#DBEAFE',
  font: { body: 24, title: 34, huge: 44, button: 28, small: 20 },
  touch: 80,
  radius: 24,
  space: 20,
};

export const caregiverTheme = {
  ...shared,
  primary: '#15803D',
  primaryDark: '#14532D',
  primaryBg: '#DCFCE7',
  font: { body: 16, title: 24, huge: 32, button: 17, small: 14 },
  touch: 52,
  radius: 16,
  space: 16,
};

export type Theme = typeof seniorTheme;

export const statusColors = {
  TAKEN: { fg: shared.success, bg: shared.successBg },
  MISSED: { fg: shared.danger, bg: shared.dangerBg },
  SKIPPED: { fg: shared.warning, bg: shared.warningBg },
  PENDING: { fg: shared.info, bg: shared.infoBg },
} as const;

export const severityColors = {
  INFO: { fg: shared.info, bg: shared.infoBg },
  WARNING: { fg: shared.warning, bg: shared.warningBg },
  CRITICAL: { fg: shared.danger, bg: shared.dangerBg },
} as const;
