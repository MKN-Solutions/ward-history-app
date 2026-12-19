// Ward info (name, stake, color, logo, activity types): cached on the device so the app opens instantly and
// offline, refreshed in the background whenever there's a connection.
import { fetchInfo, fetchStatus } from '../api/ward';
import { diag } from '../shared/diagnostics';
import { updateWard, wardById, type Registration } from './wards';

export type InfoResult = 'ok' | 'offline' | 'bad-link';

/** Fetches the ward's info. 'bad-link': the link answered, but not as a Ward History script would. */
export async function refreshInfo(wardId: string): Promise<InfoResult> {
  const r = await fetchInfo(wardId);
  if (r.kind === 'ok') {
    const before = wardById(wardId)?.info?.version;
    updateWard(wardId, { info: r.data, infoAt: Date.now() });
    if (before !== r.data.version) diag(`ward info: version ${r.data.version}`);
    return 'ok';
  }
  if (r.kind === 'network' && r.reason !== 'not-json') return 'offline';
  diag(`ward info failed: ${r.kind === 'err' ? r.code : r.reason}`);
  // An HTML page or a wrong answer: a mistyped link, or a deployment that isn't "Anyone".
  return 'bad-link';
}

/** Asks the ward whether this phone has been approved. Returns the new state, or null if it couldn't tell. */
export async function refreshRegistration(wardId: string): Promise<Registration | null> {
  const ward = wardById(wardId);
  if (!ward) return null;
  const r = await fetchStatus(wardId, ward.token);
  let next: Registration | null = null;
  if (r.kind === 'ok') next = r.data.status;
  else if (r.kind === 'err' && r.code === 'auth') next = 'new'; // the clerk deleted the row: ask again
  if (next && next !== ward.registration) {
    diag(`registration: ${ward.registration} -> ${next}`);
    updateWard(wardId, { registration: next });
  }
  return next;
}
