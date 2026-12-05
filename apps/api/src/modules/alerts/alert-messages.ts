import type { AlertType, Locale } from '@seniorcare/shared';

export interface AlertMessageVars {
  senior: string;
  medication: string | null;
  time?: string | undefined;
  takenTime?: string | undefined;
  stock?: string | undefined;
}

type Template = { title: string; body: (v: Required<Pick<AlertMessageVars, 'senior'>> & AlertMessageVars & { med: string }) => string };

const FR: Record<AlertType, Template> = {
  DOSE_LATE: {
    title: 'Prise non confirmée',
    body: (v) => `${v.senior} n'a pas encore confirmé ${v.med}${v.time ? ` de ${v.time}` : ''}.`,
  },
  DOSE_MISSED: {
    title: 'Prise manquée',
    body: (v) => `${v.senior} a manqué ${v.med}${v.time ? ` de ${v.time}` : ''}.`,
  },
  DOUBLE_DOSE_ATTEMPT: {
    title: '⚠️ Risque de double prise',
    body: (v) =>
      `${v.senior} a essayé de reprendre ${v.med}${v.takenTime ? `, déjà pris à ${v.takenTime}` : ''}.`,
  },
  DOUBLE_DOSE_RECORDED: {
    title: '🚨 Double prise enregistrée',
    body: (v) => `${v.senior} a pris ${v.med} deux fois en peu de temps. Contactez-le rapidement.`,
  },
  INTAKE_BLOCKED: {
    title: '🚨 Prise bloquée par sécurité',
    body: (v) => `${v.senior} a voulu reprendre ${v.med} trop tôt. Appelez-le pour vérifier.`,
  },
  LOW_STOCK: {
    title: 'Stock bientôt épuisé',
    body: (v) => `Il reste ${v.stock ?? 'peu'} de ${v.med} pour ${v.senior}. Pensez à renouveler.`,
  },
};

const AR: Record<AlertType, Template> = {
  DOSE_LATE: {
    title: 'جرعة غير مؤكدة',
    body: (v) => `${v.senior} لم يؤكد بعد تناول ${v.med}${v.time ? ` المقرر على الساعة ${v.time}` : ''}.`,
  },
  DOSE_MISSED: {
    title: 'جرعة فائتة',
    body: (v) => `فاتت ${v.senior} جرعة ${v.med}${v.time ? ` المقررة على الساعة ${v.time}` : ''}.`,
  },
  DOUBLE_DOSE_ATTEMPT: {
    title: '⚠️ خطر جرعة مضاعفة',
    body: (v) =>
      `حاول ${v.senior} تناول ${v.med} مرة أخرى${v.takenTime ? ` (تم تناوله على الساعة ${v.takenTime})` : ''}.`,
  },
  DOUBLE_DOSE_RECORDED: {
    title: '🚨 تم تسجيل جرعة مضاعفة',
    body: (v) => `تناول ${v.senior} ${v.med} مرتين في وقت قصير. يرجى الاتصال به بسرعة.`,
  },
  INTAKE_BLOCKED: {
    title: '🚨 تم منع الجرعة للسلامة',
    body: (v) => `أراد ${v.senior} تناول ${v.med} مبكرا. اتصل به للتحقق.`,
  },
  LOW_STOCK: {
    title: 'المخزون على وشك النفاد',
    body: (v) => `تبقى ${v.stock ?? 'كمية قليلة'} من ${v.med} لـ ${v.senior}. يرجى التجديد.`,
  },
};

/**
 * Localised caregiver push text. In privacy mode the medication name is replaced by a neutral
 * word, because push payloads transit through Google/Apple infrastructure (ADR-0008).
 */
export function renderAlertMessage(
  type: AlertType,
  locale: Locale,
  vars: AlertMessageVars,
  privacyMode: boolean,
): { title: string; body: string } {
  const template = (locale === 'ar' ? AR : FR)[type];
  const neutral = locale === 'ar' ? 'دواءه' : 'son médicament';
  const med = privacyMode || !vars.medication ? neutral : vars.medication;
  return { title: template.title, body: template.body({ ...vars, med }) };
}
