import * as Haptics from 'expo-haptics';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { isRtl } from '../i18n';
import { useSession } from '../lib/session';
import { useTheme } from './theme-context';

// ───────────── Layout ─────────────

export function Screen({
  children,
  scroll = true,
  style,
  header,
}: PropsWithChildren<{ scroll?: boolean; style?: StyleProp<ViewStyle>; header?: ReactNode }>) {
  const theme = useTheme();
  const locale = useSession((s) => s.locale);
  const content: StyleProp<ViewStyle> = [{ padding: theme.space, gap: theme.space, flexGrow: 1 }, style];
  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={{ flex: 1, backgroundColor: theme.bg, direction: isRtl(locale) ? 'rtl' : 'ltr' }}
    >
      {header}
      {scroll ? (
        <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">
          <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center', gap: theme.space }}>{children}</View>
        </ScrollView>
      ) : (
        <View style={content}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Row({
  children,
  style,
  gap,
  accessibilityLabel,
}: PropsWithChildren<{ style?: StyleProp<ViewStyle>; gap?: number; accessibilityLabel?: string }>) {
  return (
    <View accessibilityLabel={accessibilityLabel} style={[{ flexDirection: 'row', alignItems: 'center', gap: gap ?? 8 }, style]}>
      {children}
    </View>
  );
}

export function Card({ children, style, tone }: PropsWithChildren<{ style?: StyleProp<ViewStyle>; tone?: 'primary' | 'danger' | 'success' | 'warning' }>) {
  const theme = useTheme();
  const toneBg = { primary: theme.primaryBg, danger: theme.dangerBg, success: theme.successBg, warning: theme.warningBg };
  return (
    <View
      style={[
        {
          backgroundColor: tone ? toneBg[tone] : theme.card,
          borderRadius: theme.radius,
          padding: theme.space,
          gap: theme.space / 2,
          borderWidth: 1,
          borderColor: tone ? 'transparent' : theme.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

// ───────────── Text ─────────────

type Variant = 'huge' | 'title' | 'body' | 'small' | 'label';

export function T({
  children,
  variant = 'body',
  color,
  center,
  bold,
  style,
  ...rest
}: PropsWithChildren<{
  variant?: Variant;
  color?: string;
  center?: boolean;
  bold?: boolean;
  style?: StyleProp<TextStyle>;
  accessibilityRole?: 'header' | 'text' | 'alert';
  numberOfLines?: number;
  testID?: string;
}>) {
  const theme = useTheme();
  const size = { huge: theme.font.huge, title: theme.font.title, body: theme.font.body, small: theme.font.small, label: theme.font.small }[variant];
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={1.6}
      style={[
        {
          fontSize: size,
          lineHeight: Math.round(size * 1.3),
          color: color ?? (variant === 'label' ? theme.muted : theme.text),
          fontWeight: bold || variant === 'huge' || variant === 'title' ? '700' : variant === 'label' ? '600' : '400',
          textAlign: center ? 'center' : 'auto',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

// ───────────── Controls ─────────────

type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost';

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  big,
  style,
  hint,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: string;
  disabled?: boolean;
  loading?: boolean;
  big?: boolean;
  style?: StyleProp<ViewStyle>;
  hint?: string;
  testID?: string;
}) {
  const theme = useTheme();
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
    primary: { bg: theme.primary, fg: theme.white, border: theme.primary },
    secondary: { bg: theme.card, fg: theme.primaryDark, border: theme.primary },
    success: { bg: theme.success, fg: theme.white, border: theme.success },
    danger: { bg: theme.danger, fg: theme.white, border: theme.danger },
    ghost: { bg: 'transparent', fg: theme.primaryDark, border: 'transparent' },
  };
  const c = palette[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
        onPress();
      }}
      style={({ pressed }) => [
        {
          minHeight: big ? theme.touch * 1.5 : theme.touch,
          borderRadius: theme.radius,
          backgroundColor: c.bg,
          borderWidth: 2,
          borderColor: c.border,
          paddingHorizontal: theme.space,
          paddingVertical: 10,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 12,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={c.fg} /> : icon ? <Text style={{ fontSize: big ? theme.font.huge : theme.font.button }}>{icon}</Text> : null}
      <Text
        maxFontSizeMultiplier={1.4}
        style={{ color: c.fg, fontSize: big ? theme.font.huge : theme.font.button, fontWeight: '800', textAlign: 'center', flexShrink: 1 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  error,
  hint,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <T variant="label">{label}</T>
      <TextInput
        placeholderTextColor={theme.muted}
        accessibilityLabel={label}
        {...input}
        style={[
          {
            minHeight: theme.touch,
            borderWidth: 2,
            borderColor: error ? theme.danger : theme.border,
            borderRadius: theme.radius / 1.5,
            paddingHorizontal: 14,
            fontSize: theme.font.body,
            color: theme.text,
            backgroundColor: theme.card,
          },
          input.style,
        ]}
      />
      {error ? (
        <T variant="small" color={theme.danger} accessibilityRole="alert">
          {error}
        </T>
      ) : hint ? (
        <T variant="small" color={theme.muted}>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Segmented<V extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  label?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <T variant="label">{label}</T> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => onChange(o.value)}
              style={{
                minHeight: Math.min(theme.touch, 48),
                paddingHorizontal: 14,
                justifyContent: 'center',
                borderRadius: 999,
                borderWidth: 2,
                borderColor: active ? theme.primary : theme.border,
                backgroundColor: active ? theme.primaryBg : theme.card,
              }}
            >
              <Text style={{ fontSize: theme.font.small, fontWeight: active ? '700' : '500', color: active ? theme.primaryDark : theme.text }}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function ToggleRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const theme = useTheme();
  // The whole row is the touch target (seniors miss small switches).
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 48 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <T bold>{label}</T>
        {hint ? <T variant="small" color={theme.muted}>{hint}</T> : null}
      </View>
      <Switch
        style={{ transform: [{ scale: 1.3 }] }}
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: theme.primary, false: theme.border }}
        thumbColor={theme.white}
      />
    </Pressable>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
}) {
  const theme = useTheme();
  const btn = (text: string, next: number, a11y: string) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      disabled={next < min || next > max}
      onPress={() => onChange(next)}
      style={{
        width: 44,
        height: 44,
        borderRadius: 22,
        borderWidth: 2,
        borderColor: theme.primary,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: next < min || next > max ? 0.3 : 1,
      }}
    >
      <Text style={{ fontSize: 22, fontWeight: '800', color: theme.primaryDark }}>{text}</Text>
    </Pressable>
  );
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T style={{ flex: 1 }}>{label}</T>
      <Row gap={12}>
        {btn('−', value - step, `${label} −`)}
        <T bold style={{ minWidth: 72, textAlign: 'center' }}>
          {format ? format(value) : value}
        </T>
        {btn('+', value + step, `${label} +`)}
      </Row>
    </Row>
  );
}

export function ProgressBar({ value, color, height = 14 }: { value: number; color?: string; height?: number }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, borderRadius: height, backgroundColor: theme.border, overflow: 'hidden' }}
    >
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: color ?? theme.primary, borderRadius: height }} />
    </View>
  );
}

export function Pill({ label, fg, bg }: { label: string; fg: string; bg: string }) {
  const theme = useTheme();
  return (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Text style={{ color: fg, fontWeight: '700', fontSize: theme.font.small * 0.85 }}>{label}</Text>
    </View>
  );
}

export function Banner({ text, tone = 'warning' }: { text: string; tone?: 'warning' | 'danger' | 'info' | 'success' }) {
  const theme = useTheme();
  const map = {
    warning: [theme.warning, theme.warningBg],
    danger: [theme.danger, theme.dangerBg],
    info: [theme.info, theme.infoBg],
    success: [theme.success, theme.successBg],
  } as const;
  const [fg, bg] = map[tone];
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: bg, borderRadius: theme.radius / 2, padding: 12 }}>
      <Text style={{ color: fg, fontSize: theme.font.small, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 }}>
      <ActivityIndicator size="large" color={theme.primary} />
      <T color={theme.muted}>{t('common.loading')}</T>
    </View>
  );
}

export function ErrorState({ onRetry, message }: { onRetry?: () => void; message?: string }) {
  const { t } = useTranslation();
  return (
    <Card tone="danger">
      <T>{message ?? t('common.error')}</T>
      {onRetry ? <Button label={t('common.retry')} variant="secondary" onPress={onRetry} /> : null}
    </Card>
  );
}

export function LanguageToggle() {
  const locale = useSession((s) => s.locale);
  const setLocale = useSession((s) => s.setLocale);
  const { t } = useTranslation();
  return (
    <Segmented
      label={t('common.language')}
      value={locale}
      onChange={(l) => void setLocale(l)}
      options={[
        { value: 'fr', label: 'Français' },
        { value: 'ar', label: 'العربية' },
      ]}
    />
  );
}
