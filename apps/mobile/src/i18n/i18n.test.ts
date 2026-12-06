import { ar } from './ar';
import { fr } from './fr';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

const frKeys = flatten(fr as unknown as Tree);
const arKeys = flatten(ar as unknown as Tree);

describe('translations', () => {
  it('have the same keys in French and Arabic', () => {
    expect([...arKeys.keys()].sort()).toEqual([...frKeys.keys()].sort());
  });

  it('use the same interpolation variables in both languages', () => {
    const mismatches = [...frKeys].filter(([key, value]) => placeholders(value).join() !== placeholders(arKeys.get(key) ?? '').join());
    expect(mismatches.map(([key]) => key)).toEqual([]);
  });

  it('never use {{count}} (i18next plural rules need Intl.PluralRules, missing on some Hermes builds)', () => {
    const offenders = [...frKeys, ...arKeys].filter(([, v]) => v.includes('{{count}}')).map(([k]) => k);
    expect(offenders).toEqual([]);
  });

  it('have no empty Arabic strings where French has text', () => {
    const empty = [...frKeys].filter(([key, value]) => value.trim() !== '' && (arKeys.get(key) ?? '').trim() === '');
    expect(empty.map(([key]) => key)).toEqual([]);
  });
});
