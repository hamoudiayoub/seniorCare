import type { MedicationForm } from '@seniorcare/shared';

export interface CatalogEntry {
  name: string;
  nameAr: string | null;
  strength: string | null;
  form: MedicationForm;
}

/**
 * Starter catalogue of medicines frequently prescribed to seniors in Morocco (INN/DCI names and a
 * few widely known brands). Production loads the full national register (DMP) through the
 * catalogue import job; this list keeps local development and tests self-contained.
 */
export const MEDICATION_CATALOG: CatalogEntry[] = [
  // Diabetes
  { name: 'Metformine', nameAr: 'ميتفورمين', strength: '500 mg', form: 'TABLET' },
  { name: 'Metformine', nameAr: 'ميتفورمين', strength: '850 mg', form: 'TABLET' },
  { name: 'Metformine', nameAr: 'ميتفورمين', strength: '1000 mg', form: 'TABLET' },
  { name: 'Gliclazide', nameAr: 'غليكلازيد', strength: '30 mg', form: 'TABLET' },
  { name: 'Glimépiride', nameAr: 'غليميبيريد', strength: '2 mg', form: 'TABLET' },
  { name: 'Insuline glargine', nameAr: 'أنسولين غلارجين', strength: '100 UI/ml', form: 'INJECTION' },
  { name: 'Sitagliptine', nameAr: 'سيتاغليبتين', strength: '100 mg', form: 'TABLET' },
  // Hypertension & cardiology
  { name: 'Amlodipine', nameAr: 'أملوديبين', strength: '5 mg', form: 'TABLET' },
  { name: 'Amlodipine', nameAr: 'أملوديبين', strength: '10 mg', form: 'TABLET' },
  { name: 'Périndopril', nameAr: 'بيريندوبريل', strength: '5 mg', form: 'TABLET' },
  { name: 'Ramipril', nameAr: 'راميبريل', strength: '5 mg', form: 'CAPSULE' },
  { name: 'Losartan', nameAr: 'لوسارتان', strength: '50 mg', form: 'TABLET' },
  { name: 'Valsartan', nameAr: 'فالسارتان', strength: '80 mg', form: 'TABLET' },
  { name: 'Bisoprolol', nameAr: 'بيسوبرولول', strength: '5 mg', form: 'TABLET' },
  { name: 'Aténolol', nameAr: 'أتينولول', strength: '50 mg', form: 'TABLET' },
  { name: 'Hydrochlorothiazide', nameAr: 'هيدروكلوروثيازيد', strength: '25 mg', form: 'TABLET' },
  { name: 'Furosémide', nameAr: 'فوروسيميد', strength: '40 mg', form: 'TABLET' },
  { name: 'Spironolactone', nameAr: 'سبيرونولاكتون', strength: '25 mg', form: 'TABLET' },
  { name: 'Aspirine', nameAr: 'أسبرين', strength: '100 mg', form: 'TABLET' },
  { name: 'Kardégic', nameAr: 'كارديجيك', strength: '75 mg', form: 'SACHET' },
  { name: 'Clopidogrel', nameAr: 'كلوبيدوغريل', strength: '75 mg', form: 'TABLET' },
  { name: 'Atorvastatine', nameAr: 'أتورفاستاتين', strength: '20 mg', form: 'TABLET' },
  { name: 'Atorvastatine', nameAr: 'أتورفاستاتين', strength: '40 mg', form: 'TABLET' },
  { name: 'Rosuvastatine', nameAr: 'روسوفاستاتين', strength: '10 mg', form: 'TABLET' },
  { name: 'Simvastatine', nameAr: 'سيمفاستاتين', strength: '20 mg', form: 'TABLET' },
  { name: 'Acénocoumarol', nameAr: 'أسينوكومارول', strength: '4 mg', form: 'TABLET' },
  { name: 'Apixaban', nameAr: 'أبيكسابان', strength: '5 mg', form: 'TABLET' },
  // Thyroid, digestion, pain
  { name: 'Lévothyroxine', nameAr: 'ليفوثيروكسين', strength: '50 µg', form: 'TABLET' },
  { name: 'Lévothyroxine', nameAr: 'ليفوثيروكسين', strength: '100 µg', form: 'TABLET' },
  { name: 'Oméprazole', nameAr: 'أوميبرازول', strength: '20 mg', form: 'CAPSULE' },
  { name: 'Ésoméprazole', nameAr: 'إيزوميبرازول', strength: '40 mg', form: 'TABLET' },
  { name: 'Paracétamol', nameAr: 'باراسيتامول', strength: '500 mg', form: 'TABLET' },
  { name: 'Paracétamol', nameAr: 'باراسيتامول', strength: '1000 mg', form: 'TABLET' },
  { name: 'Doliprane', nameAr: 'دوليبران', strength: '1000 mg', form: 'TABLET' },
  // Neurology & psychiatry
  { name: 'Donépézil', nameAr: 'دونيبيزيل', strength: '10 mg', form: 'TABLET' },
  { name: 'Mémantine', nameAr: 'ميمانتين', strength: '20 mg', form: 'TABLET' },
  { name: 'Lévodopa + Carbidopa', nameAr: 'ليفودوبا + كاربيدوبا', strength: '250/25 mg', form: 'TABLET' },
  { name: 'Sertraline', nameAr: 'سيرترالين', strength: '50 mg', form: 'TABLET' },
  // Respiratory, bones, urology, eyes
  { name: 'Salbutamol', nameAr: 'سالبوتامول', strength: '100 µg/dose', form: 'INHALER' },
  { name: 'Calcium + Vitamine D3', nameAr: 'كالسيوم + فيتامين د3', strength: '500 mg/400 UI', form: 'TABLET' },
  { name: 'Alendronate', nameAr: 'أليندرونات', strength: '70 mg', form: 'TABLET' },
  { name: 'Tamsulosine', nameAr: 'تامسولوسين', strength: '0,4 mg', form: 'CAPSULE' },
  { name: 'Timolol collyre', nameAr: 'قطرة تيمولول', strength: '0,5 %', form: 'DROPS' },
  { name: 'Allopurinol', nameAr: 'ألوبورينول', strength: '100 mg', form: 'TABLET' },
];

/** Lower-cased, accent-free search key so that "metfor" or "levothyr" match. */
export function searchKey(...parts: (string | null | undefined)[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}
