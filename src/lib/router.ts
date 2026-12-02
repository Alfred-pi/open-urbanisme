import type { HubFacetGroup, HubFilterState, HubSortOrder } from '../types/hub';

export type AppRoute =
  | { view: 'home'; anchor?: string }
  | { view: 'hub-resources'; query: string }
  | { view: 'hub-events'; query: string }
  | { view: 'hub-groups'; query: string }
  | { view: 'hub-resource-detail'; slug: string }
  | { view: 'hub-event-detail'; slug: string }
  | { view: 'hub-group-detail'; slug: string };

const FACET_GROUPS: HubFacetGroup[] = ['type', 'domain', 'theme', 'group', 'lang', 'year'];
const VALID_SORTS: HubSortOrder[] = ['date-desc', 'date-asc', 'title-asc'];

export function createEmptyFilterState(): HubFilterState {
  return {
    q: '',
    sort: 'date-desc',
    type: [],
    domain: [],
    theme: [],
    group: [],
    lang: [],
    year: [],
  };
}

export function parseRoute(hashInput: string): AppRoute {
  const raw = (hashInput || '').replace(/^#/, '');
  if (!raw || raw === '/') {
    return { view: 'home' };
  }
  // Landing page section anchors (#about, #approach, #deploy, #research)
  if (!raw.startsWith('/')) {
    return { view: 'home', anchor: raw };
  }

  const qIdx = raw.indexOf('?');
  const pathPart = (qIdx >= 0 ? raw.slice(0, qIdx) : raw).replace(/\/+$/, '') || '/';
  const query = qIdx >= 0 ? raw.slice(qIdx + 1) : '';

  if (pathPart === '/hub' || pathPart === '/hub/resources' || pathPart === '/hub/ressources') {
    return { view: 'hub-resources', query };
  }
  if (pathPart === '/hub/events' || pathPart === '/hub/rencontres') {
    return { view: 'hub-events', query };
  }
  if (pathPart === '/hub/groups' || pathPart === '/hub/groupes') {
    return { view: 'hub-groups', query };
  }

  const resMatch = pathPart.match(/^\/hub\/(?:resources|ressources)\/([^/]+)$/);
  if (resMatch) {
    return { view: 'hub-resource-detail', slug: decodeURIComponent(resMatch[1]) };
  }

  const evMatch = pathPart.match(/^\/hub\/(?:events|rencontres)\/([^/]+)$/);
  if (evMatch) {
    return { view: 'hub-event-detail', slug: decodeURIComponent(evMatch[1]) };
  }

  const grpMatch = pathPart.match(/^\/hub\/(?:groups|groupes)\/([^/]+)$/);
  if (grpMatch) {
    return { view: 'hub-group-detail', slug: decodeURIComponent(grpMatch[1]) };
  }

  return { view: 'home' };
}

export function parseHubQuery(query: string): HubFilterState {
  const state = createEmptyFilterState();
  if (!query) return state;

  const params = new URLSearchParams(query);
  const q = params.get('q');
  if (q) state.q = q;

  const sort = params.get('sort') as HubSortOrder | null;
  if (sort && VALID_SORTS.includes(sort)) {
    state.sort = sort;
  }

  for (const g of FACET_GROUPS) {
    const val = params.get(g);
    if (!val) continue;
    const values = val
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean);
    state[g] = Array.from(new Set(values));
  }

  return state;
}

export function serializeHubQuery(state: HubFilterState): string {
  const parts: string[] = [];
  if (state.q.trim()) {
    parts.push(`q=${encodeURIComponent(state.q.trim())}`);
  }
  for (const g of FACET_GROUPS) {
    if (state[g].length > 0) {
      parts.push(`${g}=${state[g].map(encodeURIComponent).join(',')}`);
    }
  }
  if (state.sort !== 'date-desc') {
    parts.push(`sort=${state.sort}`);
  }
  return parts.join('&');
}

export function buildHubListHash(tab: 'resources' | 'events' | 'groups', state?: HubFilterState): string {
  const base = tab === 'events' ? '#/hub/events' : tab === 'groups' ? '#/hub/groups' : '#/hub';
  if (!state) return base;
  const qs = serializeHubQuery(state);
  return qs ? `${base}?${qs}` : base;
}

export function isHubRoute(route: AppRoute): boolean {
  return route.view !== 'home';
}

export function navigateToHash(hash: string, replace = false): void {
  const normalized = hash.startsWith('#') ? hash : `#${hash}`;
  if (window.location.hash === normalized) return;
  if (replace) {
    window.history.replaceState(null, '', normalized);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = normalized;
  }
}
