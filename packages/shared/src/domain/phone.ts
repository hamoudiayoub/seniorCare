/**
 * Moroccan mobile numbers: national format 06XXXXXXXX / 07XXXXXXXX, international +212 6/7 XXXXXXXX.
 * Landlines (05…) cannot receive SMS one-time codes and are rejected.
 */
const MOROCCAN_MOBILE_NSN = /^[67]\d{8}$/;

/** Returns the E.164 form (`+2126XXXXXXXX`) or `null` when the input is not a Moroccan mobile number. */
export function normalizeMoroccanMobile(input: string): string | null {
  const compact = input.replace(/[\s\-.()]/g, '');
  let nsn: string | undefined;

  if (compact.startsWith('+212')) nsn = compact.slice(4);
  else if (compact.startsWith('00212')) nsn = compact.slice(5);
  else if (compact.startsWith('212') && compact.length === 12) nsn = compact.slice(3);
  else if (compact.startsWith('0') && compact.length === 10) nsn = compact.slice(1);
  else if (compact.length === 9) nsn = compact;

  if (nsn === undefined) return null;
  if (nsn.startsWith('0')) nsn = nsn.slice(1); // tolerate "+212 06…"
  return MOROCCAN_MOBILE_NSN.test(nsn) ? `+212${nsn}` : null;
}

/** Masks a phone number for logs and UI: +212 6•• ••• •42 */
export function maskPhone(e164: string): string {
  if (e164.length < 6) return '••••';
  return `${e164.slice(0, 5)}•• ••• •${e164.slice(-2)}`;
}
