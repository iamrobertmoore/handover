// The per-room ledger: for every photo, where it was read and why. Both parties see the same ledger.
import { explain, type Reason } from './escalation';

export type Route =
  | { where: 'on_device' }
  | { where: 'awaiting_consent'; reasons: Reason[] }
  | { where: 'cloud'; reasons: Reason[]; consentBy: string; at: string }
  | { where: 'kept_on_device'; reasons: Reason[]; declinedBy: string; at: string };

export interface LedgerEntry {
  photoId: string;
  room: string;
  route: Route;
}

export interface RoomSummary {
  room: string;
  onDevice: number;
  awaitingConsent: number;
  sentWithConsent: number;
  keptAfterAsking: number;
  why: string[];
}

export function summarise(entries: LedgerEntry[]): RoomSummary[] {
  const rooms = new Map<string, RoomSummary>();
  for (const e of entries) {
    const s = rooms.get(e.room) ?? { room: e.room, onDevice: 0, awaitingConsent: 0, sentWithConsent: 0, keptAfterAsking: 0, why: [] };
    switch (e.route.where) {
      case 'on_device':
        s.onDevice++;
        break;
      case 'awaiting_consent':
        s.awaitingConsent++;
        break;
      case 'cloud':
        s.sentWithConsent++;
        break;
      case 'kept_on_device':
        s.keptAfterAsking++;
        break;
    }
    if (e.route.where !== 'on_device') for (const r of e.route.reasons) s.why.push(`${e.photoId}: ${explain(r)}`);
    rooms.set(e.room, s);
  }
  return [...rooms.values()];
}

/** Recording consent is the only way a photo's route becomes "cloud". */
export function recordConsent(entry: LedgerEntry, by: string, allow: boolean, at: string): LedgerEntry {
  if (entry.route.where !== 'awaiting_consent') throw new Error(`photo ${entry.photoId} is not awaiting consent`);
  const reasons = entry.route.reasons;
  return {
    ...entry,
    route: allow ? { where: 'cloud', reasons, consentBy: by, at } : { where: 'kept_on_device', reasons, declinedBy: by, at },
  };
}
