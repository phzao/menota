import { isCivilDate } from './civil-date.ts';

export interface ListFilter {
  from: string;
  to: string;
  taker: string;
  state: string;
  page: number;
}

const KNOWN_STATES = new Set([
  'authorized',
  'cancelled',
  'rejected',
  'uncertain',
  'needs_attention',
  'discarded',
  'allocated',
  'signed',
  'submitting',
  'pending',
]);
const FIRST_PAGE = 1;
const PENDING_STATE = 'pending';

function single(value: string | string[] | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function listFilter(
  params: Record<string, string | string[] | undefined>,
): ListFilter {
  const page = Number.parseInt(single(params.pagina), 10);
  const from = single(params.de);
  const to = single(params.ate);
  const state = single(params.situacao);
  return {
    from: isCivilDate(from) ? from : '',
    to: isCivilDate(to) ? to : '',
    taker: single(params.tomador)
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, ''),
    state: KNOWN_STATES.has(state) ? state : '',
    page: Number.isFinite(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
  };
}

export function listHref(
  path: string,
  filter: ListFilter,
  page: number,
): string {
  const params = new URLSearchParams();
  if (filter.from) params.set('de', filter.from);
  if (filter.to) params.set('ate', filter.to);
  if (filter.taker) params.set('tomador', filter.taker);
  if (filter.state && filter.state !== PENDING_STATE)
    params.set('situacao', filter.state);
  if (page > FIRST_PAGE) params.set('pagina', String(page));
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}
