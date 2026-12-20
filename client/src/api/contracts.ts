/**
 * A zod schema for every answer from a ward's Apps Script
 * A backend that drifts shows up as a clear `invalid` error instead
 * of a mystery bug further on.
 */
import { z } from 'zod';

export const ERR_CODES = [
  'auth',
  'pending',
  'blocked',
  'duplicate',
  'invalid',
  'too_large',
  'rate_limited',
  'server',
] as const;
export type ErrCode = (typeof ERR_CODES)[number];

export const ErrReply = z.object({ ok: z.literal(false), err: z.string() });

export const WardInfo = z.object({
  ok: z.literal(true),
  wardName: z.string(),
  stakeName: z.string(),
  unitNumber: z.string().default(''),
  color: z.string().regex(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i).catch('#1f5f8b'),
  activityTypes: z.array(z.string()),
  logo: z
    .string()
    .refine((s) => s === '' || /^data:image\/(png|jpeg|webp|gif);base64,/.test(s))
    .catch(''),
  /** New phones can upload at once (the clerk blocks any they don't want); false: the clerk approves each. */
  approveNewPhones: z.boolean().catch(false),
  version: z.string(),
});
export type WardInfo = z.infer<typeof WardInfo>;

export const RegStatus = z.enum(['pending', 'approved', 'blocked']);
export const StatusReply = z.object({ ok: z.literal(true), status: RegStatus });
export const OkReply = z.object({ ok: z.literal(true) });
/** videoStart / videoChunk: the next byte the ward wants, or done. */
export const VideoReply = z.object({ ok: z.literal(true), next: z.number().int().nonnegative().optional(), done: z.boolean().optional() });

export type Consent = 'social' | 'historyOnly';
