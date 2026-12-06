import {
  MEAL_INSTRUCTIONS,
  MEDICATION_FORMS,
  type CreateTreatmentRequest,
  type MealInstruction,
  type Medication,
  type MedicationForm,
  type Treatment,
} from '@seniorcare/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../../components/theme-context';
import { Banner, Button, Card, Field, Row, Segmented, Stepper, T } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { qk, useArchiveTreatment, useMedicationSearch, useSaveTreatment } from '../../lib/api/queries';
import { confirmAsync } from '../../lib/dialog';
import { localDate } from '../../lib/format';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const PRESETS = ['08:00', '13:00', '20:00'];
const PILL_COLORS = ['#FFFFFF', '#FDE68A', '#FCA5A5', '#93C5FD', '#86EFAC', '#C4B5FD'];

/**
 * Remote treatment configuration (FR-10..18). Medicines are picked from the catalogue (no free
 * text required for the senior — report requirement), with schedule, meal timing and stock.
 */
export function TreatmentForm({
  seniorId,
  treatment,
  onDone,
}: {
  seniorId: string;
  treatment?: Treatment;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const qc = useQueryClient();
  const save = useSaveTreatment(seniorId);
  const archive = useArchiveTreatment(seniorId);

  const [query, setQuery] = useState('');
  const [medication, setMedication] = useState<Pick<Medication, 'id' | 'name' | 'strength' | 'form'> | null>(null);
  const [customName, setCustomName] = useState(treatment && !treatment.medicationId ? treatment.displayName : '');
  const [strength, setStrength] = useState(treatment?.strength ?? '');
  const [form, setForm] = useState<MedicationForm>(treatment?.form ?? 'TABLET');
  const [doseQuantity, setDoseQuantity] = useState(treatment?.doseQuantity ?? 1);
  const [doseUnit, setDoseUnit] = useState(treatment?.doseUnit ?? t('form.TABLET').toLowerCase());
  const [times, setTimes] = useState<string[]>(treatment?.timesOfDay ?? ['08:00']);
  const [newTime, setNewTime] = useState('');
  const [meal, setMeal] = useState<MealInstruction>(treatment?.mealInstruction ?? 'NONE');
  const [pillColor, setPillColor] = useState<string | null>(treatment?.pillColor ?? null);
  const [startDate, setStartDate] = useState(treatment?.startDate ?? localDate());
  const [endDate, setEndDate] = useState(treatment?.endDate ?? '');
  const [stock, setStock] = useState(treatment?.stockQuantity != null ? String(treatment.stockQuantity) : '');
  const [lowStock, setLowStock] = useState(treatment?.lowStockThreshold != null ? String(treatment.lowStockThreshold) : '');
  const [notes, setNotes] = useState(treatment?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  const search = useMedicationSearch(query);

  function addTime(value: string) {
    if (!TIME_RE.test(value)) return setError(t('treatment.timeInvalid'));
    setError(null);
    setTimes((prev) => [...new Set([...prev, value])].sort());
    setNewTime('');
  }

  async function submit() {
    setError(null);
    if (!treatment && !medication && customName.trim().length < 2) return setError(t('treatment.nameRequired'));
    const body: CreateTreatmentRequest & { version?: number } = {
      ...(medication ? { medicationId: medication.id } : customName.trim() ? { customName: customName.trim() } : {}),
      ...(strength.trim() ? { strength: strength.trim() } : {}),
      form,
      doseQuantity,
      doseUnit: doseUnit.trim() || t(`form.${form}`),
      mealInstruction: meal,
      ...(pillColor ? { pillColor } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      timesOfDay: times,
      startDate,
      ...(endDate ? { endDate } : treatment ? { endDate: null } : {}),
      ...(stock ? { stockQuantity: Number(stock) } : {}),
      ...(lowStock ? { lowStockThreshold: Number(lowStock) } : {}),
      ...(treatment ? { version: treatment.version } : {}),
    };
    try {
      await save.mutateAsync({ id: treatment?.id, body });
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TREATMENT_VERSION_CONFLICT') {
        await qc.invalidateQueries({ queryKey: qk.treatments(seniorId) });
        return setError(t('treatment.conflict'));
      }
      const details = err instanceof ApiError ? err.problem?.errors?.map((e) => `${e.path}: ${e.message}`).join('\n') : null;
      setError(details || (err instanceof ApiError && err.isNetwork ? t('common.networkError') : t('common.error')));
    }
  }

  return (
    <View style={{ gap: theme.space }}>
      {!treatment ? (
        <Card>
          <Field
            testID="treatment-search"
            label={t('treatment.search')}
            placeholder={t('treatment.searchPlaceholder')}
            value={medication ? `${medication.name} ${medication.strength ?? ''}` : query}
            onChangeText={(v) => {
              setMedication(null);
              setQuery(v);
            }}
          />
          {!medication && search.data?.length ? (
            <View style={{ gap: 6 }}>
              {search.data.map((m) => (
                <Pressable
                  key={m.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setMedication(m);
                    setForm(m.form);
                    setStrength(m.strength ?? '');
                    setDoseUnit(t(`form.${m.form}`).toLowerCase());
                  }}
                  style={{ padding: 12, borderRadius: 12, backgroundColor: theme.primaryBg }}
                >
                  <Text style={{ fontSize: theme.font.body, fontWeight: '600', color: theme.text }}>
                    {m.name} {m.strength ?? ''}
                  </Text>
                  <Text style={{ color: theme.muted }}>
                    {[m.nameAr, t(`form.${m.form}`)].filter(Boolean).join(' · ')}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {!medication ? <Field label={t('treatment.customName')} value={customName} onChangeText={setCustomName} /> : null}
        </Card>
      ) : (
        <T variant="title">{treatment.displayName}</T>
      )}

      <Card>
        <Field label={t('treatment.strength')} value={strength} onChangeText={setStrength} placeholder="500 mg" />
        <Segmented
          label={t('treatment.form')}
          value={form}
          onChange={setForm}
          options={MEDICATION_FORMS.map((f) => ({ value: f, label: t(`form.${f}`) }))}
        />
        <Stepper
          label={t('treatment.quantity')}
          value={doseQuantity}
          min={0.5}
          max={20}
          step={0.5}
          onChange={setDoseQuantity}
          format={(v) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
        />
        <Field label={t('treatment.unit')} value={doseUnit} onChangeText={setDoseUnit} />
        <View style={{ gap: 6 }}>
          <T variant="label">Couleur</T>
          <Row gap={10}>
            {PILL_COLORS.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="radio"
                accessibilityState={{ checked: pillColor === c }}
                accessibilityLabel={c}
                onPress={() => setPillColor(pillColor === c ? null : c)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: c,
                  borderWidth: pillColor === c ? 4 : 2,
                  borderColor: pillColor === c ? theme.primary : theme.border,
                }}
              />
            ))}
          </Row>
        </View>
      </Card>

      <Card>
        <T variant="label">{t('treatment.times')}</T>
        <Row style={{ flexWrap: 'wrap' }}>
          {times.map((time) => (
            <Pressable
              key={time}
              accessibilityRole="button"
              accessibilityLabel={`${time} ✕`}
              onPress={() => times.length > 1 && setTimes(times.filter((x) => x !== time))}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: theme.primary }}
            >
              <Text style={{ color: theme.white, fontWeight: '700', fontSize: theme.font.body }}>{time} ✕</Text>
            </Pressable>
          ))}
        </Row>
        <Row style={{ flexWrap: 'wrap' }}>
          {PRESETS.filter((p) => !times.includes(p)).map((p) => (
            <Button key={p} variant="secondary" label={`+ ${p}`} onPress={() => addTime(p)} style={{ minHeight: 40 }} />
          ))}
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Field label="HH:MM" value={newTime} onChangeText={setNewTime} placeholder="21:30" maxLength={5} />
          </View>
          <Button label={t('treatment.addTime')} onPress={() => addTime(newTime)} style={{ marginTop: 22 }} />
        </Row>
        <Segmented
          label={t('treatment.meal')}
          value={meal}
          onChange={setMeal}
          options={MEAL_INSTRUCTIONS.map((m) => ({ value: m, label: m === 'NONE' ? '—' : t(`meal.${m}`) }))}
        />
      </Card>

      <Card>
        <Row>
          <View style={{ flex: 1 }}>
            <Field label={t('treatment.startDate')} value={startDate} onChangeText={setStartDate} placeholder="2026-06-15" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={`${t('treatment.endDate')} (${t('common.optional')})`} value={endDate} onChangeText={setEndDate} placeholder="—" />
          </View>
        </Row>
        <Row>
          <View style={{ flex: 1 }}>
            <Field label={t('treatment.stock')} value={stock} onChangeText={(v) => setStock(v.replace(/[^\d.]/g, ''))} keyboardType="numeric" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label={t('treatment.lowStock')} value={lowStock} onChangeText={(v) => setLowStock(v.replace(/[^\d.]/g, ''))} keyboardType="numeric" />
          </View>
        </Row>
        <Field label={t('treatment.notes')} value={notes} onChangeText={setNotes} multiline />
      </Card>

      {error ? <Banner tone="danger" text={error} /> : null}
      <Button testID="treatment-save" label={t('common.save')} loading={save.isPending} onPress={submit} />
      {treatment ? (
        <Button
          variant="danger"
          label={t('treatment.archive')}
          loading={archive.isPending}
          onPress={async () => {
            if (await confirmAsync(t('treatment.archiveConfirm'), { ok: t('treatment.archive'), cancel: t('common.cancel') })) {
              await archive.mutateAsync(treatment.id);
              onDone();
            }
          }}
        />
      ) : null}
    </View>
  );
}
