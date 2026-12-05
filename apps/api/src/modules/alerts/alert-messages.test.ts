import { ALERT_TYPES, LOCALES } from '@seniorcare/shared';
import { describe, expect, it } from 'vitest';
import { renderAlertMessage } from './alert-messages';

describe('renderAlertMessage', () => {
  const vars = { senior: 'Ahmed', medication: 'Metformine 850 mg', time: '08:00', takenTime: '08:05', stock: '3 comprimés' };

  it.each(ALERT_TYPES.flatMap((type) => LOCALES.map((locale) => [type, locale] as const)))(
    'renders %s in %s',
    (type, locale) => {
      const m = renderAlertMessage(type, locale, vars, false);
      expect(m.title.length).toBeGreaterThan(3);
      expect(m.body).toContain('Ahmed');
      expect(m.body).toContain('Metformine');
    },
  );

  it('renders French copy', () => {
    expect(renderAlertMessage('DOUBLE_DOSE_ATTEMPT', 'fr', vars, false)).toEqual({
      title: '⚠️ Risque de double prise',
      body: 'Ahmed a essayé de reprendre Metformine 850 mg, déjà pris à 08:05.',
    });
  });

  it('hides the medication in privacy mode (push payloads transit through Google/Apple)', () => {
    for (const locale of LOCALES) {
      for (const type of ALERT_TYPES) {
        expect(renderAlertMessage(type, locale, vars, true).body).not.toContain('Metformine');
      }
    }
  });
});
