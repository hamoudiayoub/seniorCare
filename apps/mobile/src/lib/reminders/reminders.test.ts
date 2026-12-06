import type { PlannedReminder } from '@seniorcare/shared';
import i18n from '../../i18n';
import { dose } from '../../test-utils/fixtures';
import { buildReminderContent } from './index';

const reminder = (doseIds: string[], style: PlannedReminder['style'] = 'ORDER'): PlannedReminder => ({
  key: `r-${doseIds.join('-')}`,
  fireAt: new Date('2026-06-15T07:00:00Z'),
  items: doseIds.map((doseId) => ({ doseId, sequence: 0, style })),
  style,
});

describe('buildReminderContent', () => {
  beforeAll(() => i18n.changeLanguage('fr'));

  it('opens the confirmation screen of a single dose', () => {
    const d = dose();
    const content = buildReminderContent(reminder([d.id]), new Map([[d.id, d]]), i18n.t);
    expect(content.title).toBe(i18n.t('notif.title'));
    expect(content.body).toBe('Metformine 850 mg — 1 comprimé');
    expect(content.data).toEqual({ type: 'dose.reminder', doseIds: [d.id], url: `/senior/dose/${d.id}` });
  });

  it('groups doses due at the same time into one notification', () => {
    const a = dose();
    const b = dose({ medication: { ...dose().medication, displayName: 'Amlodipine', strength: '5 mg' } });
    const content = buildReminderContent(reminder([a.id, b.id]), new Map([[a.id, a], [b.id, b]]), i18n.t);
    expect(content.title).toBe(i18n.t('notif.titleMany'));
    expect(content.body.split('\n')).toHaveLength(2);
    expect(content.data.url).toBe('/senior');
  });

  it('asks a question for follow-up reminders (cognitive-safety wording)', () => {
    const d = dose();
    const content = buildReminderContent(reminder([d.id], 'QUESTION'), new Map([[d.id, d]]), i18n.t);
    expect(content.title).toBe(i18n.t('notif.titleQuestion'));
  });

  it('is localised in Arabic', async () => {
    await i18n.changeLanguage('ar');
    const d = dose();
    const content = buildReminderContent(reminder([d.id]), new Map([[d.id, d]]), i18n.t);
    expect(content.title).toBe(i18n.t('notif.title'));
    expect(content.title).not.toBe(i18n.getFixedT('fr')('notif.title'));
    await i18n.changeLanguage('fr');
  });

  it('skips doses that are no longer in the plan', () => {
    const content = buildReminderContent(reminder(['gone']), new Map(), i18n.t);
    expect(content.data.doseIds).toEqual([]);
    expect(content.data.url).toBe('/senior');
  });
});
