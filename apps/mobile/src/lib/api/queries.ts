import type {
  AdherenceReport,
  Alert,
  AlertsPage,
  CareLink,
  CodeResponse,
  CreateSeniorRequest,
  CreateTreatmentRequest,
  Dose,
  IntakeRequest,
  IntakeResult,
  Medication,
  MeResponse,
  Senior,
  SeniorOverview,
  Treatment,
  UpdateMeRequest,
  UpdateSeniorSettingsRequest,
  User,
} from '@seniorcare/shared';
import { useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { api } from './index';

export const qk = {
  me: ['me'] as const,
  seniors: ['seniors'] as const,
  senior: (id: string) => ['seniors', id] as const,
  doses: (id: string, from: string, to: string) => ['seniors', id, 'doses', from, to] as const,
  treatments: (id: string) => ['seniors', id, 'treatments'] as const,
  links: (id: string) => ['seniors', id, 'care-links'] as const,
  adherence: (id: string, from: string, to: string) => ['seniors', id, 'adherence', from, to] as const,
  alerts: (seniorId?: string) => ['alerts', seniorId ?? 'all'] as const,
  medications: (q: string) => ['medications', q] as const,
  plan: (id: string) => ['plan', id] as const,
};

const enc = encodeURIComponent;

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => api.get<MeResponse>('/v1/me') });

export const useSeniors = () =>
  useQuery({ queryKey: qk.seniors, queryFn: () => api.get<SeniorOverview[]>('/v1/seniors'), refetchInterval: 60_000 });

export const useSenior = (id: string) =>
  useQuery({ queryKey: qk.senior(id), queryFn: () => api.get<Senior>(`/v1/seniors/${id}`) });

export const useDoses = (id: string, from: string, to: string) =>
  useQuery({
    queryKey: qk.doses(id, from, to),
    queryFn: () => api.get<Dose[]>(`/v1/seniors/${id}/doses?from=${enc(from)}&to=${enc(to)}`),
    placeholderData: keepPreviousData,
  });

export const useTreatments = (id: string) =>
  useQuery({ queryKey: qk.treatments(id), queryFn: () => api.get<Treatment[]>(`/v1/seniors/${id}/treatments`) });

export const useCareLinks = (id: string) =>
  useQuery({ queryKey: qk.links(id), queryFn: () => api.get<CareLink[]>(`/v1/seniors/${id}/care-links`) });

export const useAdherence = (id: string, from: string, to: string) =>
  useQuery({
    queryKey: qk.adherence(id, from, to),
    queryFn: () => api.get<AdherenceReport>(`/v1/seniors/${id}/adherence?from=${from}&to=${to}`),
  });

export const useAlerts = (seniorId?: string) =>
  useQuery({
    queryKey: qk.alerts(seniorId),
    queryFn: () => api.get<AlertsPage>(`/v1/alerts?status=all&limit=50${seniorId ? `&seniorId=${seniorId}` : ''}`),
  });

export const useMedicationSearch = (q: string) =>
  useQuery({
    queryKey: qk.medications(q),
    queryFn: () => api.get<Medication[]>(`/v1/medications?q=${enc(q)}&limit=8`),
    enabled: q.trim().length >= 2,
    staleTime: 5 * 60_000,
  });

// ───────────── Mutations ─────────────

export function useCreateSenior() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateSeniorRequest) => api.post<Senior>('/v1/seniors', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.seniors }),
  });
}

export function useUpdateSeniorSettings(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdateSeniorSettingsRequest) => api.patch<Senior>(`/v1/seniors/${id}/settings`, patch),
    onSuccess: (senior) => {
      qc.setQueryData(qk.senior(id), senior);
      void qc.invalidateQueries({ queryKey: qk.seniors });
    },
  });
}

export const usePairingCode = (id: string) =>
  useMutation({ mutationFn: () => api.post<CodeResponse>(`/v1/seniors/${id}/pairing-codes`) });

export const useInvitation = (id: string) =>
  useMutation({ mutationFn: () => api.post<CodeResponse>(`/v1/seniors/${id}/invitations`) });

export function useAcceptInvitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { code: string; relationship: string }) => api.post<CareLink>('/v1/care-links/accept', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.seniors }),
  });
}

export function useRevokeLink(seniorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => api.delete(`/v1/care-links/${linkId}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.links(seniorId) });
      void qc.invalidateQueries({ queryKey: qk.seniors });
    },
  });
}

export function useSaveTreatment(seniorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: CreateTreatmentRequest & { version?: number } }) =>
      id
        ? api.patch<Treatment>(`/v1/seniors/${seniorId}/treatments/${id}`, body)
        : api.post<Treatment>(`/v1/seniors/${seniorId}/treatments`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.senior(seniorId) }),
  });
}

export function useArchiveTreatment(seniorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/v1/seniors/${seniorId}/treatments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.senior(seniorId) }),
  });
}

/** Caregiver confirms an intake on behalf of the senior (e.g. after a phone call). */
export function useRecordIntake(seniorId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ doseId, body }: { doseId: string; body: IntakeRequest }) =>
      api.post<IntakeResult>(`/v1/doses/${doseId}/intake`, body),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.senior(seniorId) });
      void qc.invalidateQueries({ queryKey: qk.seniors });
    },
  });
}

export function useAcknowledgeAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (alertId: string) => api.post<Alert>(`/v1/alerts/${alertId}/acknowledge`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['alerts'] });
      void qc.invalidateQueries({ queryKey: qk.seniors });
    },
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: UpdateMeRequest) => api.patch<User>('/v1/me', patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.me }),
  });
}
