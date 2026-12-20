/**
 * Calls to a ward's Apps Script web app.
 *
 * Apps Script is RPC, not REST: one URL, always HTTP 200, errors in the body,
 * the answer arrives through a 302 to script.googleusercontent.com. POSTs use
 * text/plain so the browser sends no CORS preflight. The body is read as text
 * and parsed defensively: Google sometimes answers with an HTML error page.
 *
 * Every call ends in one of three outcomes:
 *   ok       - a valid answer
 *   err      - the script answered { ok:false, err } (or an answer we can't use)
 *   network  - no usable answer: offline, timeout, HTML page. Always retryable.
 */
import type { z } from 'zod';
import { ERR_CODES, ErrCode, ErrReply } from './contracts';
import { endpoint } from '../ward/wards';
import { diag } from '../shared/diagnostics';

export type Result<T> = { kind: 'ok'; data: T } | { kind: 'err'; code: ErrCode } | { kind: 'network'; reason: string };

const TIMEOUT_MS = 60_000;

function toErrCode(s: string): ErrCode {
  return (ERR_CODES as readonly string[]).includes(s) ? (s as ErrCode) : 'server';
}

async function call<S extends z.ZodTypeAny>(
  wardId: string,
  init: RequestInit,
  query: string,
  schema: S,
  timeoutMs = TIMEOUT_MS,
): Promise<Result<z.infer<S>>> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let text: string;
  try {
    const r = await fetch(endpoint(wardId) + query, { ...init, signal: ctrl.signal, redirect: 'follow' });
    text = await r.text();
  } catch {
    const reason = ctrl.signal.aborted ? 'timeout' : 'offline';
    return { kind: 'network', reason };
  } finally {
    clearTimeout(timer);
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    // An HTML page: a Google error, a login page (wrong "Who has access"), an outage.
    diag(`api: not JSON (${text.slice(0, 60).replace(/\s+/g, ' ')})`);
    return { kind: 'network', reason: 'not-json' };
  }

  const err = ErrReply.safeParse(body);
  if (err.success) {
    const detail = (body as { detail?: unknown }).detail;
    if (typeof detail === 'string' && detail) diag(`api: ${err.data.err}: ${detail.slice(0, 200)}`);
    return { kind: 'err', code: toErrCode(err.data.err) };
  }
  const ok = schema.safeParse(body);
  if (ok.success) return { kind: 'ok', data: ok.data };
  diag(`api: contract mismatch: ${ok.error.issues[0]?.path.join('.')}`);
  return { kind: 'err', code: 'invalid' };
}

export function post<S extends z.ZodTypeAny>(wardId: string, body: Record<string, unknown>, schema: S, timeoutMs?: number) {
  return call(
    wardId,
    { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) },
    '',
    schema,
    timeoutMs,
  );
}



export function getJson<S extends z.ZodTypeAny>(wardId: string, query: string, schema: S, timeoutMs?: number) {
  return call(wardId, { method: 'GET' }, query, schema, timeoutMs);
}
