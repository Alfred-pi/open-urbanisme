import { useMemo } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  buildActiveChips,
  buildSearchableDocs,
  countActiveFilters,
  normalizeText,
  runHubFilter,
  tokenizeQuery,
} from '../../lib/hubFilter';
import { getLocalizedLabel } from '../../lib/hubHelpers';
import { getLocalizedGroupFields, getLocalizedGroupName } from '../../lib/hubI18n';
import {
  buildHubListHash,
  createEmptyFilterState,
  navigateToHash,
  parseHubQuery,
} from '../../lib/router';
import type {
  HubFacetGroup,
  HubFilterState,
  HubIndexData,
  HubSortOrder,
} from '../../types/hub';
import { EventCard, GroupCard, ResourceCard } from './HubCards';
import { HubIntro } from './HubIntro';
import type { HubSectionTab } from './HubIntro';
import { HubSidebar } from './HubSidebar';
import type { FacetDefinition } from './HubSidebar';
import { HubToolbar } from './HubToolbar';

interface HubListPageProps {
  data: HubIndexData;
  activeTab: HubSectionTab;
  queryString: string;
}

const RESOURCE_FACETS: HubFacetGroup[] = ['type', 'domain', 'theme', 'group', 'year', 'lang'];
const EVENT_FACETS: HubFacetGroup[] = ['type', 'year', 'domain', 'theme', 'group'];

export function HubListPage({ data, activeTab, queryString }: HubListPageProps) {
  const { lang: language, t } = useLanguage();
  const h = t.hub;

  const state = useMemo(() => parseHubQuery(queryString), [queryString]);
  const activeGroups = activeTab === 'events' ? EVENT_FACETS : RESOURCE_FACETS;

  const items = activeTab === 'events' ? data.events : data.resources;
  const searchableDocs = useMemo(
    () => buildSearchableDocs(items, language, data.groups, data.taxonomies),
    [items, language, data.groups, data.taxonomies],
  );

  const { filtered, counts } = useMemo(
    () => runHubFilter(searchableDocs, state, activeGroups),
    [searchableDocs, state, activeGroups],
  );

  // Groups filtering for the Groups tab
  const filteredGroups = useMemo(() => {
    if (activeTab !== 'groups') return data.groups;
    const tokens = tokenizeQuery(state.q);
    if (tokens.length === 0) return data.groups;
    return data.groups.filter((g) => {
      const loc = getLocalizedGroupFields(g, language);
      const hay = normalizeText(
        `${g.name} ${g.description} ${g.location} ${loc.name} ${loc.description} ${loc.location}`,
      );
      return tokens.every((tok) => hay.includes(tok));
    });
  }, [activeTab, data.groups, language, state.q]);

  const updateState = (next: HubFilterState, replace = false) => {
    const hash = buildHubListHash(activeTab, next);
    navigateToHash(hash, replace);
  };

  const handleQueryChange = (q: string) => {
    updateState({ ...state, q }, true);
  };

  const handleSortChange = (sort: HubSortOrder) => {
    updateState({ ...state, sort }, true);
  };

  const handleToggleFacet = (group: HubFacetGroup, value: string) => {
    const prev = state[group];
    const nextVals = prev.includes(value)
      ? prev.filter((v) => v !== value)
      : [...prev, value];
    updateState({ ...state, [group]: nextVals });
  };

  const handleSelectChipFacet = (group: HubFacetGroup, value: string) => {
    if (!state[group].includes(value)) {
      updateState({ ...state, [group]: [...state[group], value] });
    }
    const resultsEl = document.getElementById('hub-results');
    resultsEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleReset = () => {
    updateState(createEmptyFilterState());
  };

  const handleTabSelect = (tab: HubSectionTab) => {
    const nextHash = buildHubListHash(tab);
    navigateToHash(nextHash);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Build facet option definitions sorted logically (only options present in this tab)
  const facetDefs = useMemo<FacetDefinition[]>(() => {
    const present = {
      type: new Set<string>(),
      domain: new Set<string>(),
      theme: new Set<string>(),
      group: new Set<string>(),
      year: new Set<string>(),
      lang: new Set<string>(),
    };
    for (const item of items) {
      if (item.typeId) present.type.add(item.typeId);
      item.domains.forEach((d) => present.domain.add(d));
      item.themes.forEach((th) => present.theme.add(th));
      if (item.group) present.group.add(item.group.id);
      if (item.year) present.year.add(item.year);
      if (item.lang) present.lang.add(item.lang);
    }

    const typeMap = activeTab === 'events' ? data.taxonomies.eventTypes : data.taxonomies.topicTypes;
    const typeOpts = Array.from(present.type)
      .map((id) => {
        const sample = items.find((i) => i.typeId === id);
        return {
          value: id,
          label: getLocalizedLabel(typeMap[id] || sample?.typeLabel, language, id),
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label, language));

    const domainOpts = Array.from(present.domain)
      .map((id) => ({
        value: id,
        label: getLocalizedLabel(data.taxonomies.domains[id], language, id),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, language));

    const themeOpts = Array.from(present.theme)
      .map((id) => ({
        value: id,
        label: getLocalizedLabel(data.taxonomies.themes[id], language, id),
      }))
      .sort((a, b) => a.label.localeCompare(b.label, language));

    const groupOpts = Array.from(present.group)
      .map((id) => {
        const grp = data.groups.find((g) => g.id === id);
        if (grp) {
          return { value: id, label: getLocalizedGroupFields(grp, language).name };
        }
        const ref = items.find((i) => i.group?.id === id)?.group;
        return { value: id, label: getLocalizedGroupName(data.groups, ref, language) || id };
      })
      .sort((a, b) => a.label.localeCompare(b.label, language));

    const yearOpts = Array.from(present.year)
      .sort((a, b) => b.localeCompare(a))
      .map((y) => ({ value: y, label: y }));

    const langNames: Record<string, string> = {
      fr: h.langFr,
      en: h.langEn,
      es: h.langEs,
    };
    const langOpts = Array.from(present.lang)
      .sort()
      .map((code) => ({ value: code, label: langNames[code] || code.toUpperCase() }));

    const defs: Record<HubFacetGroup, FacetDefinition> = {
      type: {
        group: 'type',
        title: activeTab === 'events' ? h.facetEventType : h.facetType,
        options: typeOpts,
        defaultOpen: true,
      },
      domain: {
        group: 'domain',
        title: h.facetDomain,
        options: domainOpts,
        defaultOpen: true,
      },
      theme: {
        group: 'theme',
        title: h.facetTheme,
        options: themeOpts,
        defaultOpen: true,
        searchable: true,
      },
      group: {
        group: 'group',
        title: h.facetGroup,
        options: groupOpts,
        defaultOpen: false,
        searchable: true,
      },
      year: {
        group: 'year',
        title: h.facetYear,
        options: yearOpts,
        defaultOpen: activeTab === 'events',
      },
      lang: {
        group: 'lang',
        title: h.facetLang,
        options: langOpts,
        defaultOpen: false,
      },
    };

    return activeGroups.map((g) => defs[g]);
  }, [activeGroups, activeTab, data.groups, data.taxonomies, h, items, language]);

  const groupLabels: Record<HubFacetGroup, string> = {
    type: activeTab === 'events' ? h.facetEventType : h.facetType,
    domain: h.facetDomain,
    theme: h.facetTheme,
    group: h.facetGroup,
    year: h.facetYear,
    lang: h.facetLang,
  };

  const resolveOptionLabel = (group: HubFacetGroup, value: string): string => {
    const def = facetDefs.find((f) => f.group === group);
    return def?.options.find((o) => o.value === value)?.label || value;
  };

  const activeFilterCount = countActiveFilters(state, activeGroups);
  const hasActiveFilters = activeFilterCount > 0 || state.sort !== 'date-desc';

  const activeChips = buildActiveChips(
    state,
    activeGroups,
    groupLabels,
    resolveOptionLabel,
    () => handleQueryChange(''),
    (group, value) => handleToggleFacet(group, value),
  );

  return (
    <div className="hub-page">
      <a className="hub-skip-link" href="#hub-results">
        {h.skipToResults}
      </a>

      <HubIntro
        activeTab={activeTab}
        counts={data.stats}
        extractedAt={data.extractedAt}
        query={state.q}
        onQueryChange={handleQueryChange}
        onTabSelect={handleTabSelect}
      />

      {activeTab === 'groups' ? (
        <div className="hub-wrap hub-groups-section" id="hub-results" tabIndex={-1}>
          <div className="hub-toolbar">
            <p className="hub-result-count" aria-live="polite">
              {filteredGroups.length}{' '}
              {filteredGroups.length <= 1 ? h.groupSingular : h.groupPlural}
            </p>
            {state.q.trim() && (
              <button
                type="button"
                className="hub-btn"
                onClick={() => handleQueryChange('')}
              >
                {h.resetFilters}
              </button>
            )}
          </div>

          {filteredGroups.length === 0 ? (
            <div className="hub-empty">
              <p className="hub-empty__title">{h.emptyTitle}</p>
              <p className="hub-empty__hint">{h.emptyHint}</p>
              <button type="button" className="hub-btn hub-btn--primary" onClick={() => handleQueryChange('')}>
                {h.resetFilters}
              </button>
            </div>
          ) : (
            <ul className="hub-groups-grid" role="list">
              {filteredGroups.map((group) => (
                <GroupCard key={group.id} group={group} />
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="hub-wrap hub-layout">
          <HubSidebar
            facets={facetDefs}
            state={state}
            counts={counts}
            activeFilterCount={activeFilterCount}
            onToggle={handleToggleFacet}
          />

          <section className="hub-results" id="hub-results" tabIndex={-1}>
            <h2 className="sr-only">
              {activeTab === 'events' ? h.eventsHeading : h.resourcesHeading}
            </h2>

            <HubToolbar
              visibleCount={filtered.length}
              totalCount={items.length}
              nounSingular={activeTab === 'events' ? h.eventSingular : h.resourceSingular}
              nounPlural={activeTab === 'events' ? h.eventPlural : h.resourcePlural}
              sort={state.sort}
              hasActiveFilters={hasActiveFilters}
              chips={activeChips}
              onSortChange={handleSortChange}
              onReset={handleReset}
            />

            {filtered.length === 0 ? (
              <div className="hub-empty">
                <p className="hub-empty__title">{h.emptyTitle}</p>
                <p className="hub-empty__hint">{h.emptyHint}</p>
                <button type="button" className="hub-btn hub-btn--primary" onClick={handleReset}>
                  {h.resetFilters}
                </button>
              </div>
            ) : (
              <ul className="hub-grid" role="list">
                {filtered.map(({ item }) =>
                  activeTab === 'events' ? (
                    <EventCard
                      key={item.id}
                      item={item}
                      groups={data.groups}
                      taxonomies={data.taxonomies}
                      onSelectFacet={handleSelectChipFacet}
                    />
                  ) : (
                    <ResourceCard
                      key={item.id}
                      item={item}
                      groups={data.groups}
                      taxonomies={data.taxonomies}
                      onSelectFacet={handleSelectChipFacet}
                    />
                  ),
                )}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
