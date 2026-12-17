import type { Channel, Role } from '../../shared/domain.ts';
import type {
  Board,
  ClinicDetail,
  ComposeView,
  ImportPreview,
  PublicContract,
  RowInput,
} from '../../shared/types.ts';

export class ApiError extends Error {
  readonly fields: Record<string, string>;

  constructor(message: string, fields: Record<string, string> = {}) {
    super(message);
    this.fields = fields;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method };
  if (body instanceof File) {
    init.headers = { 'Content-Type': 'application/octet-stream' };
    init.body = body;
  } else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError('Could not reach the server. Check that it is running and try again.');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    throw new ApiError(data?.error ?? 'The server sent back something unexpected.', data?.fields);
  }
  return data as T;
}

export interface DetailsInput {
  contactName: string;
  contactTitle: string;
  email: string;
  phone: string;
  sites: number;
  clients: number | null;
  bcba: number | null;
  rbt: number | null;
  system: string;
  funders: string[];
  nextStep: string;
}

export const api = {
  board: () => request<Board>('GET', '/board'),
  clinic: (id: string) => request<ClinicDetail>('GET', `/clinics/${id}`),
  createClinic: (input: RowInput) => request<{ id: string }>('POST', '/clinics', input),
  saveDetails: (id: string, input: DetailsInput) =>
    request<void>('PUT', `/clinics/${id}/details`, input),
  move: (id: string, stage: number) =>
    request<{ needsOwner: boolean }>('PUT', `/clinics/${id}/stage`, { stage }),
  assign: (id: string, role: Role, rep: string | null) =>
    request<void>('PUT', `/clinics/${id}/owner`, { role, rep }),
  setRevisit: (id: string, date: string | null) =>
    request<void>('PUT', `/clinics/${id}/revisit`, { date }),
  addNote: (id: string, note: { title: string; body: string; blocking: boolean }) =>
    request<void>('POST', `/clinics/${id}/notes`, note),
  resolveBlocker: (id: string, blockerId: number) =>
    request<void>('POST', `/clinics/${id}/blockers/${blockerId}/resolve`),
  sendContract: (id: string) => request<void>('POST', `/clinics/${id}/contract`),

  compose: (id: string, channel: Channel) =>
    request<ComposeView>('GET', `/clinics/${id}/compose/${channel}`),
  sendMessage: (id: string, message: { channel: Channel; body: string; templateId?: string }) =>
    request<{ status: 'sent' | 'queued' }>('POST', `/clinics/${id}/messages`, message),
  requestOptIn: (id: string) => request<void>('POST', `/clinics/${id}/opt-in`),

  previewImport: (file: File) =>
    request<ImportPreview>('POST', `/imports?filename=${encodeURIComponent(file.name)}`, file),
  commitImport: (id: string) => request<{ imported: number }>('POST', `/imports/${id}/commit`),

  publicContract: (token: string) => request<PublicContract>('GET', `/public/contracts/${token}`),
  openContract: (token: string) => request<void>('POST', `/public/contracts/${token}/open`),
  signContract: (token: string, name: string) =>
    request<void>('POST', `/public/contracts/${token}/sign`, { name }),
  optIn: (token: string) =>
    request<{ clinic: string; phoneEnding: string; confirmed: boolean }>(
      'GET',
      `/public/opt-in/${token}`,
    ),
  confirmOptIn: (token: string) => request<void>('POST', `/public/opt-in/${token}`),
};
