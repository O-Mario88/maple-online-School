/**
 * The application's Centre step (Edwin's School Connect mockup 06, approved 19 Dec 2026): the selected examination
 * and its board, the registration centre and the venue the candidate sits at, where they are, and the fee split as
 * the board and the centre set it. The Go API's answers (GET /national-exams/applications/{id}/ and its centre/)
 * become what the page draws; the design build draws the sample through the same shape.
 */
import type { components } from '@/lib/api/schema';
import { formatMoney } from '@/lib/finance/fees';

type Schemas = components['schemas'];
export type ApiCentre = Schemas['ExamApplicationCentre'];
export type ApiVenue = ApiCentre['venues'][number];
type ApiCentreCard = ApiCentre['centre'];
type HomeExam = Schemas['ExamRegistrationHome']['exams'][number];

/** The application as the step needs it (the API's whole application fits). */
export interface CentreStepApplication {
  readonly id: number;
  readonly reference: string;
  readonly status: string;
  readonly sitting?: { readonly id: number } | null;
  readonly fees: Schemas['ExamApplicationFees'];
}

export interface CentreStepInput {
  readonly application: CentreStepApplication;
  readonly centre: ApiCentre;
  /** The sittings Maple has checked, for the Country & Board choice. */
  readonly offers: readonly HomeExam[];
}

export interface BoardChoice {
  readonly key: string;
  readonly label: string;
  readonly boardName: string;
  readonly sittings: string;
  readonly current: boolean;
  readonly flag: 'uganda' | null;
}

export interface CentreCard {
  readonly name: string;
  readonly number: string;
  readonly hall: string;
  readonly address: string;
  readonly capacity: string;
  readonly places: string;
}

export interface VenueChoice {
  readonly id: number;
  readonly label: string;
  readonly card: CentreCard;
}

export interface FeeLine {
  readonly label: string;
  readonly amount: string;
}

export interface CentreStepData {
  readonly applicationId: number;
  readonly reference: string;
  readonly editable: boolean;
  readonly exam: { readonly title: string; readonly board: string; readonly badge: string };
  readonly boards: readonly BoardChoice[];
  readonly registration: CentreCard;
  readonly placesOpen: boolean;
  readonly venues: readonly VenueChoice[];
  readonly sittingId: number | null;
  readonly mapTitle: string;
  readonly mapVenues: readonly ApiVenue[];
  /** Every venue with where it is, so the plan follows the learner's choice. */
  readonly allVenues: readonly ApiVenue[];
  readonly fees: { readonly title: string; readonly lines: readonly FeeLine[]; readonly total: string };
}

/** Statuses in which the learner may still change their application. */
const EDITABLE = ['draft', 'info_required', 'returned'];

const ugx = (n: number) => formatMoney(n, 'UGX');
const candidates = (n: number | null) => (n ? `${n.toLocaleString('en-US')} candidates` : 'Not given');
const withCode = (name: string, code: string) => (code ? `${name} (${code})` : name);

function boardChoices(offers: readonly HomeExam[], c: ApiCentreCard): BoardChoice[] {
  const open = offers.filter((o) => o.years.length > 0);
  const keys = [...new Set(open.map((o) => `${o.country}|${o.board}`))];
  return keys.map((key) => {
    const [country, board] = key.split('|');
    const current = country === c.country && board === c.board;
    const exams = open.filter((o) => o.country === country && o.board === board);
    return {
      key,
      label: `${country} — ${board}`,
      boardName: current && c.board_name ? c.board_name : board,
      sittings: current ? `${c.exam} ${c.year}` : exams.map((e) => `${e.code} ${e.years.join(', ')}`).join(' · '),
      current,
      flag: country === 'Uganda' ? 'uganda' : null,
    };
  });
}

function venueCard(v: ApiVenue): CentreCard {
  return { name: v.name, number: v.code, hall: v.hall, address: v.address, capacity: candidates(v.capacity), places: '' };
}

export function feeLines(f: Schemas['ExamApplicationFees'], board: string): FeeLine[] {
  const boardLines =
    f.registration_fee_ugx > 0
      ? [
          { label: `Registration fee (${board})`, amount: ugx(f.registration_fee_ugx) },
          { label: 'Examination fee (per candidate)', amount: ugx(f.examination_fee_ugx) },
        ]
      : [{ label: `Examination fee (${board})`, amount: ugx(f.board_fee_ugx) }];
  return [...boardLines, { label: 'Centre administration fee', amount: ugx(f.centre_charge_ugx) }];
}

export function adaptCentreStep({ application, centre, offers }: CentreStepInput): CentreStepData {
  const c = centre.centre;
  const main = centre.venues.find((v) => v.kind === 'main') ?? centre.venues[0];
  const sittingId = application.sitting?.id ?? main?.id ?? null;
  const sitting = centre.venues.find((v) => v.id === sittingId);
  const shown = [main, sitting].filter((v, i, all): v is ApiVenue => !!v && all.indexOf(v) === i);
  return {
    applicationId: application.id,
    reference: application.reference,
    editable: EDITABLE.includes(application.status),
    exam: {
      title: `${c.exam_name} (${c.exam})`,
      board: c.board_name ? `${c.board_name} (${c.board})` : c.board,
      badge: `${c.exam} ${c.year}`,
    },
    boards: boardChoices(offers, c),
    registration: {
      name: c.name,
      number: c.centre_number,
      hall: main?.hall ?? '',
      address: main?.address ?? '',
      capacity: candidates(c.capacity),
      places: c.places_left === null ? '' : `${c.places_left.toLocaleString('en-US')} places left`,
    },
    placesOpen: c.places_left === null || c.places_left > 0,
    venues: centre.venues.map((v) => ({ id: v.id, label: withCode(v.name, v.code), card: venueCard(v) })),
    sittingId,
    mapTitle: shown.map((v) => v.name).join(' & ') || c.name,
    mapVenues: shown,
    allVenues: centre.venues,
    fees: { title: `Fee breakdown (${c.exam} ${c.year})`, lines: feeLines(application.fees, c.board), total: ugx(application.fees.total_ugx) },
  };
}

// --- The centre location plan: venues placed by their coordinates, north up, with a true scale bar. ---

const METRES_PER_DEGREE = 111_320;
/** The least ground a plan shows, so one venue or two close together don't fill the frame. */
const MIN_SPAN_METRES = 400;
const SCALE_STEPS = [50, 100, 250, 500, 1000, 2000, 5000, 10_000, 25_000];
/** The scale bar's preferred length on screen. */
const BAR_PIXELS = 110;

export interface PlanFrame {
  readonly width: number;
  readonly height: number;
  readonly pad: number;
}

export interface PlanPoint {
  readonly id: number;
  readonly x: number;
  readonly y: number;
}

export interface VenuePlan {
  readonly points: readonly PlanPoint[];
  readonly scale: { readonly metres: number; readonly pixels: number; readonly label: string };
}

type Located = Pick<ApiVenue, 'id' | 'lat' | 'lng'>;

export function venuePlan(venues: readonly Located[], frame: PlanFrame): VenuePlan {
  const placed = venues.filter((v): v is Located & { lat: number; lng: number } => v.lat != null && v.lng != null);
  if (placed.length === 0) return { points: [], scale: { metres: 0, pixels: 0, label: '' } };
  const midLat = placed.reduce((sum, v) => sum + v.lat, 0) / placed.length;
  const eastPerDegree = METRES_PER_DEGREE * Math.cos((midLat * Math.PI) / 180);
  const xs = placed.map((v) => v.lng * eastPerDegree);
  const ys = placed.map((v) => -v.lat * METRES_PER_DEGREE);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const innerW = frame.width - 2 * frame.pad;
  const innerH = frame.height - 2 * frame.pad;
  const pxPerMetre = Math.min(innerW / Math.max(maxX - minX, MIN_SPAN_METRES), innerH / Math.max(maxY - minY, MIN_SPAN_METRES));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const points = placed.map((v, i) => ({
    id: v.id,
    x: frame.width / 2 + (xs[i] - cx) * pxPerMetre,
    y: frame.height / 2 + (ys[i] - cy) * pxPerMetre,
  }));
  const metres = SCALE_STEPS.reduce((best, m) => (Math.abs(m * pxPerMetre - BAR_PIXELS) < Math.abs(best * pxPerMetre - BAR_PIXELS) ? m : best));
  return { points, scale: { metres, pixels: metres * pxPerMetre, label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m` } };
}
