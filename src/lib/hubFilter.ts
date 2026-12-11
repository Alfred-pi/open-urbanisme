import type { Language } from '../i18n/translations';
import type {
  HubFacetGroup,
  HubFilterState,
  HubGroup,
  HubIndexItem,
  HubSortOrder,
  HubTaxonomies,
} from '../types/hub';
import { getLocalizedGroupName, getLocalizedItemFields } from './hubI18n.ts';

const SINGLE_VALUE_GROUPS: ReadonlySet<HubFacetGroup> = new Set(['type', 'year', 'lang', 'group']);

export interface SearchableDoc {
  item: HubIndexItem;
  sortTitle: string;
  haystack: string;
  facets: Record<HubFacetGroup, string[]>;
}

/**
 * Diacritic-insensitive, ligature-aware normalizer matching hub.openbusiness.world.
 */
export function normalizeText(input: string): string {
  let s = String(input ?? '').toLowerCase();
  if (typeof s.normalize === 'function') {
    s = s.normalize('NFD');
  }
  return s
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u2018\u2019\u02bc\u0060\u00b4]/g, "'")
    .replace(/\u0153/g, 'oe')
    .replace(/\u00e6/g, 'ae')
    .replace(/\u00df/g, 'ss')
    .replace(/\s+/g, ' ');
}

export function tokenizeQuery(q: string): string[] {
  const n = normalizeText(q).trim();
  return n ? n.split(' ') : [];
}

export function buildSearchableDocs(
  items: HubIndexItem[],
  lang?: Language,
  groups?: HubGroup[],
  taxonomies?: HubTaxonomies,
): SearchableDoc[] {
  return items.map((item) => {
    const loc = lang ? getLocalizedItemFields(item, lang) : null;
    const displayTitle = loc ? loc.title : item.title;
    const extraParts: string[] = [item.searchText || item.title];

    if (lang) {
      if (loc) {
        extraParts.push(loc.title, loc.summary, loc.eventDate, loc.location);
      }
      if (item.typeLabel?.[lang]) {
        extraParts.push(item.typeLabel[lang]);
      }
      if (item.group && groups) {
        extraParts.push(getLocalizedGroupName(groups, item.group, lang));
      }
      if (taxonomies) {
        for (const did of item.domains) {
          const lbl = taxonomies.domains[did]?.[lang];
          if (lbl) extraParts.push(lbl);
        }
        for (const tid of item.themes) {
          const lbl = taxonomies.themes[tid]?.[lang];
          if (lbl) extraParts.push(lbl);
        }
      }
    }

    return {
      item,
      sortTitle: normalizeText(displayTitle).replace(/^[^a-z0-9]+/, ''),
      haystack: normalizeText(extraParts.filter(Boolean).join(' ')),
      facets: {
        type: item.typeId ? [item.typeId] : [],
        domain: item.domains,
        theme: item.themes,
        group: item.group ? [item.group.id] : [],
        lang: item.lang ? [item.lang] : [],
        year: item.year ? [item.year] : [],
      },
    };
  });
}

function matchesFacetGroup(doc: SearchableDoc, group: HubFacetGroup, selected: string[]): boolean {
  if (selected.length === 0) return true;
  const values = doc.facets[group];
  if (SINGLE_VALUE_GROUPS.has(group)) {
    return values.length > 0 && selected.includes(values[0]);
  }
  for (let i = 0; i < values.length; i++) {
    if (selected.includes(values[i])) return true;
  }
  return false;
}

export function matchesDoc(
  doc: SearchableDoc,
  state: HubFilterState,
  tokens: string[],
  activeGroups: HubFacetGroup[],
  excludeGroup?: HubFacetGroup,
): boolean {
  for (let i = 0; i < tokens.length; i++) {
    if (!doc.haystack.includes(tokens[i])) return false;
  }
  for (const g of activeGroups) {
    if (g === excludeGroup) continue;
    if (!matchesFacetGroup(doc, g, state[g])) return false;
  }
  return true;
}

export function sortDocs(docs: SearchableDoc[], sort: HubSortOrder): SearchableDoc[] {
  const copy = [...docs];
  copy.sort((a, b) => {
    if (sort === 'title-asc') {
      return a.sortTitle.localeCompare(b.sortTitle) || Number(b.item.id) - Number(a.item.id);
    }
    const da = a.item.date || '0000-00-00';
    const db = b.item.date || '0000-00-00';
    if (sort === 'date-asc') {
      return da.localeCompare(db) || Number(a.item.id) - Number(b.item.id);
    }
    // date-desc (default)
    return db.localeCompare(da) || Number(b.item.id) - Number(a.item.id);
  });
  return copy;
}

export interface FacetCounts {
  [group: string]: Record<string, number>;
}

/**
 * Filter, sort, and compute cross-faceted counts (each facet excludes its own selection
 * so users can pick alternative or additional values cleanly, matching hub.openbusiness.world).
 */
export function runHubFilter(
  docs: SearchableDoc[],
  state: HubFilterState,
  activeGroups: HubFacetGroup[],
): { filtered: SearchableDoc[]; counts: FacetCounts } {
  const tokens = tokenizeQuery(state.q);
  const filtered = sortDocs(
    docs.filter((doc) => matchesDoc(doc, state, tokens, activeGroups)),
    state.sort,
  );

  const counts: FacetCounts = {};
  for (const g of activeGroups) {
    const map: Record<string, number> = {};
    for (const doc of docs) {
      if (!matchesDoc(doc, state, tokens, activeGroups, g)) continue;
      for (const val of doc.facets[g]) {
        map[val] = (map[val] || 0) + 1;
      }
    }
    counts[g] = map;
  }

  return { filtered, counts };
}

export function countActiveFilters(state: HubFilterState, activeGroups: HubFacetGroup[]): number {
  let n = state.q.trim() ? 1 : 0;
  for (const g of activeGroups) {
    n += state[g].length;
  }
  return n;
}

export interface ActiveChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export function buildActiveChips(
  state: HubFilterState,
  activeGroups: HubFacetGroup[],
  groupLabels: Record<HubFacetGroup, string>,
  resolveOptionLabel: (group: HubFacetGroup, value: string) => string,
  onClearQuery: () => void,
  onRemoveFacet: (group: HubFacetGroup, value: string) => void,
): ActiveChip[] {
  const chips: ActiveChip[] = [];
  if (state.q.trim()) {
    chips.push({
      key: 'q',
      label: `« ${state.q.trim()} »`,
      onRemove: onClearQuery,
    });
  }
  for (const g of activeGroups) {
    for (const val of state[g]) {
      chips.push({
        key: `${g}:${val}`,
        label: `${groupLabels[g]} : ${resolveOptionLabel(g, val)}`,
        onRemove: () => onRemoveFacet(g, val),
      });
    }
  }
  return chips;
}
