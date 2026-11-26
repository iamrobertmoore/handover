// A made-up flat with two clerk reports, written for this demo in the style real reports use. Nothing here comes
// from a real property, tenant or clerk.
import type { ImportedReport, ReportItem, ReportRoom } from '../import/types';

const item = (ref: string, name: string, atCheckIn: string, atCheckOut: string): ReportItem => ({ ref, name, atCheckIn, atCheckOut });
const room = (ref: string, name: string, items: ReportItem[]): ReportRoom => ({ ref, name, items, photos: [] });

/** The earlier report: the end of the previous tenancy, which became this tenancy's check-in baseline. */
export const SAMPLE_EARLIER: ImportedReport = {
  format: 'inventorybase',
  kind: 'check_out',
  title: 'Sample flat, check-out report',
  checkInDate: '2022-09-01',
  checkOutDate: '2024-08-28',
  warnings: [],
  unplaced: [],
  rooms: [
    room('3', 'Entrance Hall', [
      item('3.1', 'Walls', 'Painted white. Good condition.', 'Rub marks to paintwork beside power point. 2x plug holes at high level.'),
      item('3.2', 'Light switch', 'White plastic. Working.', 'Grime to wall beneath switch.'),
    ]),
    room('4', 'Stairs and Landing', [
      item('4.1', 'Walls', 'Painted white. Good.', 'Good, clean.'),
      item('4.2', 'Ceiling', 'Painted white. Good.', 'Good.'),
    ]),
    room('5', 'Kitchen', [
      item('5.1', 'Worktops', 'Laminate, oak effect. Good.', 'Minor scratches beside sink. Clean.'),
      item('5.2', 'Oven', 'Clean, all shelves present.', 'Light grease to inner door glass.'),
    ]),
    room('6', 'Living Room', [
      item('6.1', 'Ceiling', 'Painted white. Good.', 'Good.'),
      item('6.2', 'Floor', 'Laminate, grey oak effect. Good.', 'Light scratches by window. Some marking throughout.'),
    ]),
    room('8', 'Bedroom One', [
      item('8.1', 'Ceiling', 'Painted white. Good.', 'Hairline crack to ceiling at corner above window.'),
    ]),
    room('9', 'Bedroom Two', [
      item('9.1', 'Walls', 'Painted white. Good.', 'Rubbing to paintwork above bed head.'),
    ]),
    room('10', 'Bathroom', [
      item('10.1', 'Shower screen', 'Glass, clean.', 'Limescale build-up to base of shower screen.'),
      item('10.2', 'Sealant', 'White silicone, good.', 'Mildew to silicone seal along bath.'),
    ]),
  ],
};

/** The check-out under review: the right-hand column lists what the clerk calls new. */
export const SAMPLE_CHECK_OUT: ImportedReport = {
  format: 'inventorybase',
  kind: 'check_out',
  title: 'Sample flat, check-out report',
  checkInDate: '2024-09-02',
  checkOutDate: '2026-09-18',
  warnings: [],
  unplaced: [],
  rooms: [
    room('2', 'Front Door and Entrance Hall', [
      item('2.1', 'Walls', 'Painted white. Good.', 'As Check In + scuffing to wall by socket. 3x screw holes above skirting.'),
      item('2.2', 'Light switch', 'Good.', 'As Check In + dirt marks to wall below switch.'),
      item('2.3', 'Ceiling', 'Good.', 'As Check In'),
    ]),
    room('3', 'Stairs and Landing', [
      item('3.1', 'Walls', 'Good.', 'Chip to plaster on wall corner by stairs, corner bead showing.'),
      item('3.2', 'Ceiling', 'Good.', 'Paint chips along edge of bulkhead.'),
    ]),
    room('4', 'Kitchen', [
      item('4.1', 'Worktops', 'Minor scratches beside sink.', 'As Check In + burn mark to worktop right of hob.'),
      item('4.2', 'Oven', 'Light grease to inner door glass.', 'Grease to inner door glass. Requires cleaning.'),
    ]),
    room('5', 'Reception Room', [
      item('5.1', 'Ceiling', 'Good.', 'Crack to ceiling line above curtain pole.'),
      item('5.2', 'Floor', 'Light scratches by window.', 'As Check In + 3x brown stains to floor by desk.'),
    ]),
    room('7', 'Bedroom One (Front)', [
      item('7.1', 'Ceiling', 'Good.', 'Crack to ceiling at corner above window.'),
    ]),
    room('8', 'Bedroom Two (Rear)', [
      item('8.1', 'Walls', 'Good.', 'As Check In + scuffing and marks to wall above bed.'),
    ]),
    room('9', 'Bathroom', [
      item('9.1', 'Shower screen', 'Limescale build-up to base.', 'Limescale to shower screen. Requires descaling.'),
      item('9.2', 'Sealant', 'Good.', 'As Check In + mould to sealant by bath.'),
    ]),
  ],
};

/** The landlord's proposed deductions for the sample, in pounds, by "itemRef:mark", with "itemRef:*" for any mark
 *  on that item. Made up, at the kind of figures a small UK landlord or agent proposes. */
/** The made-up deposit held for the sample flat, in pounds. */
export const SAMPLE_DEPOSIT = 1200;

export const SAMPLE_DEDUCTIONS: Record<string, number> = {
  '2.1:scuff': 45,
  '2.1:fixing hole': 60,
  '2.1:hole': 60,
  '2.2:*': 15,
  '3.1:*': 85,
  '3.2:*': 40,
  '4.1:*': 120,
  '4.2:*': 35,
  '5.1:*': 90,
  '5.2:*': 75,
  '7.1:*': 90,
  '8.1:*': 45,
  '9.1:*': 25,
  '9.2:*': 30,
};

/** A photo for the sample, served from public/sample/ and captioned with an item ref, as a clerk captions one. */
export interface SamplePhoto {
  file: string;
  report: 'earlier' | 'check-out';
  ref: string;
}

/** Photos of ordinary wear in a lived-in home, taken for this demo, cropped and stripped of metadata. The same mark
 *  appears in both reports where the earlier report recorded it. */
export const SAMPLE_PHOTOS: SamplePhoto[] = [
  { file: 'hall-walls-2024.jpg', report: 'earlier', ref: '3.1' },
  { file: 'hall-switch-2024.jpg', report: 'earlier', ref: '3.2' },
  { file: 'bed1-ceiling-2024.jpg', report: 'earlier', ref: '8.1' },
  { file: 'bed2-walls-2024.jpg', report: 'earlier', ref: '9.1' },
  { file: 'hall-walls-2026.jpg', report: 'check-out', ref: '2.1' },
  { file: 'hall-switch-2026.jpg', report: 'check-out', ref: '2.2' },
  { file: 'stairs-walls-2026.jpg', report: 'check-out', ref: '3.1' },
  { file: 'stairs-ceiling-2026.jpg', report: 'check-out', ref: '3.2' },
  { file: 'living-ceiling-2026.jpg', report: 'check-out', ref: '5.1' },
  { file: 'living-floor-2026.jpg', report: 'check-out', ref: '5.2' },
  { file: 'bed1-ceiling-2026.jpg', report: 'check-out', ref: '7.1' },
  { file: 'bed2-walls-2026.jpg', report: 'check-out', ref: '8.1' },
];

/** The two sample reports with their photos loaded as bytes, so they show exactly as a real report's photos do.
 *  A photo that cannot be fetched is left out. */
export async function loadSample(photos = SAMPLE_PHOTOS, get: (url: string) => Promise<Response> = fetch) {
  const withPhotos = async (report: ImportedReport, which: SamplePhoto['report']): Promise<ImportedReport> => {
    const mine = photos.filter((p) => p.report === which);
    const loaded = await Promise.all(
      mine.map(async (p) => {
        try {
          const r = await get(`${import.meta.env.BASE_URL}sample/${p.file}`);
          if (!r.ok) return null;
          return { ...p, bytes: new Uint8Array(await r.arrayBuffer()) };
        } catch {
          return null;
        }
      }),
    );
    return {
      ...report,
      rooms: report.rooms.map((room) => ({
        ...room,
        photos: loaded
          .filter((p) => p !== null && p.ref.split('.')[0] === room.ref)
          .map((p, i) => ({ id: `sample-${which}-${p!.file}-${i}`, ref: p!.ref, bytes: p!.bytes, mimeType: 'image/jpeg' as const, page: 0 })),
      })),
    };
  };
  const [target, earlier] = await Promise.all([withPhotos(SAMPLE_CHECK_OUT, 'check-out'), withPhotos(SAMPLE_EARLIER, 'earlier')]);
  return { target, earlier };
}

/** The sample's report text, exactly as the cloud will read it: what the consent dialog shows. */
export function sampleText(reports: ImportedReport[]) {
  return reports
    .map((r) => [r.title + ` (${r.checkInDate ?? '?'} to ${r.checkOutDate ?? '?'})`, ...r.rooms.flatMap((room) => room.items.map((i) => `  ${room.name}, ${i.name}: ${[i.atCheckIn, i.atCheckOut].filter(Boolean).join(' | ')}`))].join('\n'))
    .join('\n');
}

