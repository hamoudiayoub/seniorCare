import { planReminders, type Dose, type PlannedReminder, type PlanResponse } from '@seniorcare/shared';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';
import { EAS_PROJECT_ID } from '../config';
import { medName, quantity } from '../format';

export const DOSE_CATEGORY = 'dose';
export const ACTION_TAKEN = 'TAKEN';
export const ACTION_SNOOZE = 'SNOOZE';
export const REMINDER_CHANNEL = 'reminders';
export const ALERT_CHANNEL = 'alerts';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';

/** Registers channels, the "I took it / in 15 min" actions and the foreground presentation. */
export async function setupNotifications(t: TFunction): Promise<void> {
  if (!supported) return;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL, {
      name: t('notif.channelReminders'),
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 600, 300, 600, 300, 600],
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
    });
    await Notifications.setNotificationChannelAsync(ALERT_CHANNEL, {
      name: t('notif.channelAlerts'),
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY, [
    { identifier: ACTION_TAKEN, buttonTitle: t('notif.actionTaken'), options: { opensAppToForeground: true } },
    { identifier: ACTION_SNOOZE, buttonTitle: t('notif.actionSnooze'), options: { opensAppToForeground: false } },
  ]);
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!supported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

/** Expo push token, or null in the simulator / web / builds without an EAS project id. */
export async function getPushToken(): Promise<string | null> {
  if (!supported || !Device.isDevice || !EAS_PROJECT_ID) return null;
  try {
    const token = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
    return token.data;
  } catch {
    return null;
  }
}

export interface ReminderContent {
  title: string;
  body: string;
  data: { type: 'dose.reminder'; doseIds: string[]; url: string };
}

/** Pure: localized text of one planned reminder (unit-tested). */
export function buildReminderContent(
  reminder: PlannedReminder,
  dosesById: ReadonlyMap<string, Dose>,
  t: TFunction,
): ReminderContent {
  const doses = reminder.items.map((i) => dosesById.get(i.doseId)).filter((d): d is Dose => Boolean(d));
  const first = doses[0];
  const doseIds = doses.map((d) => d.id);
  const url = doseIds.length === 1 ? `/senior/dose/${doseIds[0]}` : '/senior';
  if (!first) return { title: t('notif.titleMany'), body: '', data: { type: 'dose.reminder', doseIds, url } };

  const title =
    reminder.style === 'QUESTION' ? t('notif.titleQuestion') : doses.length > 1 ? t('notif.titleMany') : t('notif.title');
  const body = doses
    .map((d) => t('notif.body', { med: medName(d.medication), qty: quantity(d.medication) }))
    .join('\n');
  return { title, body, data: { type: 'dose.reminder', doseIds, url } };
}

/**
 * Re-plans every local notification from the offline plan (ADR-0002). Idempotent: identifiers
 * are stable keys, and the whole set is replaced, so confirmed doses stop ringing (finding R3).
 */
export async function scheduleReminders(plan: PlanResponse, t: TFunction, now = new Date()): Promise<number> {
  if (!supported) return 0;
  const planned = planReminders(
    plan.doses.map((d) => ({
      id: d.id,
      status: d.status,
      scheduledAt: new Date(d.scheduledAt),
      snoozedUntil: d.snoozedUntil ? new Date(d.snoozedUntil) : null,
    })),
    plan.senior.settings,
    { now },
  );
  const byId = new Map(plan.doses.map((d) => [d.id, d]));
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const reminder of planned) {
    const content = buildReminderContent(reminder, byId, t);
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.key,
      content: {
        ...content,
        categoryIdentifier: DOSE_CATEGORY,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: reminder.fireAt, channelId: REMINDER_CHANNEL },
    });
  }
  return planned.length;
}

export async function cancelAllReminders(): Promise<void> {
  if (supported) await Notifications.cancelAllScheduledNotificationsAsync();
}
