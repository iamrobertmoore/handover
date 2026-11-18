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
      item('3.1', 'Walls', 'Painted white. Good condition.', 'Light scuffs to lower levels by front door. 2x screw holes left of coat hooks.'),
      item('3.2', 'Carpet', 'Grey loop pile. Good, clean.', 'Light wear to walkway.'),
    ]),
    room('5', 'Kitchen', [
      item('5.1', 'Worktops', 'Laminate, oak effect. Good.', 'Minor scratches beside sink. Clean.'),
      item('5.2', 'Oven', 'Clean, all shelves present.', 'Light grease to inner door glass.'),
    ]),
    room('6', 'Living Room', [
      item('6.1', 'Walls', 'Painted magnolia. Good.', 'Marks throughout. Picture hook above fireplace.'),
      item('6.2', 'Carpet', 'Beige twist pile. Good.', 'Light flattening by sofa.'),
    ]),
    room('8', 'Bedroom One', [
      item('8.1', 'Walls', 'Painted white. Good.', 'Light scuffs. Small dent to wall behind door at high level.'),
      item('8.2', 'Wardrobe', 'Two doors, rail present.', 'Rail present. Hinge to left door loose.'),
    ]),
    room('9', 'Bedroom Two', [
      item('9.1', 'Walls', 'Painted white. Good.', '4x white plastic hooks above bed head. Blu tack marks by window.'),
    ]),
    room('10', 'Bathroom', [
      item('10.1', 'Shower screen', 'Glass, clean.', 'Light limescale to base of screen.'),
      item('10.2', 'Sealant', 'White silicone, good.', 'Slight mould spotting to corner by bath.'),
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
      item('2.1', 'Walls', 'Light scuffs to lower levels by front door.', 'As Check In + 2x screw holes to wall left of coat hooks.'),
      item('2.2', 'Carpet', 'Light wear to walkway.', 'As Check In + light soiling to walkway.'),
      item('2.3', 'Ceiling', 'Good.', 'As Check In'),
    ]),
    room('4', 'Kitchen', [
      item('4.1', 'Worktops', 'Minor scratches beside sink.', 'As Check In + burn mark to worktop right of hob.'),
      item('4.2', 'Oven', 'Light grease to inner door glass.', 'Grease to inner door glass and oven floor. Requires cleaning.'),
    ]),
    room('5', 'Reception Room', [
      item('5.1', 'Walls', 'Marks throughout.', 'As Check In + 2x fitment holes to wall left of window.'),
      item('5.2', 'Carpet', 'Light flattening by sofa.', 'As Check In + red wine stain approx 10cm by sofa.'),
    ]),
    room('7', 'Bedroom One (Front)', [
      item('7.1', 'Walls', 'Light scuffs.', 'As Check In + 1x small dent to wall behind door.'),
      item('7.2', 'Wardrobe', 'Rail present.', 'As Check In + left door hinge loose.'),
    ]),
    room('8', 'Bedroom Two (Rear)', [
      item('8.1', 'Walls', 'Picture hooks throughout.', 'As Check In + 4x plastic hooks to wall above bed.'),
    ]),
    room('9', 'Bathroom', [
      item('9.1', 'Shower screen', 'Light limescale to base.', 'Limescale to shower screen. Requires descaling.'),
      item('9.2', 'Sealant', 'Good.', 'As Check In + mould to sealant by bath.'),
    ]),
  ],
};

/** A photo for the sample, served from public/sample/ and captioned with an item ref, as a clerk captions one. */
export interface SamplePhoto {
  file: string;
  report: 'earlier' | 'check-out';
  ref: string;
}

/** Photos of ordinary wear, taken for this demo. Empty until they exist; the sample then runs on text alone. */
export const SAMPLE_PHOTOS: SamplePhoto[] = [];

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
