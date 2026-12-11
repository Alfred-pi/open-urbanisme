import { Archive, Search, X } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import { formatHubDate } from '../../lib/hubHelpers';

export type HubSectionTab = 'resources' | 'events' | 'groups';

interface HubIntroProps {
  activeTab: HubSectionTab;
  counts: {
    resources: number;
    events: number;
    groups: number;
    attachments: number;
  };
  extractedAt: string;
  query: string;
  onQueryChange: (value: string) => void;
  onTabSelect: (tab: HubSectionTab) => void;
}

export function HubIntro({
  activeTab,
  counts,
  extractedAt,
  query,
  onQueryChange,
  onTabSelect,
}: HubIntroProps) {
  const { lang, t } = useLanguage();
  const h = t.hub;
  const formattedExtractedAt = formatHubDate(extractedAt, extractedAt, lang);

  const title =
    activeTab === 'events'
      ? h.eventsHeading
      : activeTab === 'groups'
        ? h.groupsHeading
        : h.resourcesHeading;

  const lead =
    activeTab === 'events'
      ? h.eventsLead.replace('{events}', String(counts.events))
      : activeTab === 'groups'
        ? h.groupsLead.replace('{groups}', String(counts.groups))
        : h.resourcesLead
            .replace('{resources}', String(counts.resources))
            .replace('{attachments}', String(counts.attachments));

  const searchPlaceholder =
    activeTab === 'events'
      ? h.searchEventsPlaceholder
      : activeTab === 'groups'
        ? h.searchGroupsPlaceholder
        : h.searchPlaceholder;

  const tabs: Array<{ id: HubSectionTab; label: string; shortLabel: string; count: number; href: string }> = [
    {
      id: 'resources',
      label: h.tabResources,
      shortLabel: h.tabResources,
      count: counts.resources,
      href: '#/hub',
    },
    {
      id: 'events',
      label: h.tabEventsLong,
      shortLabel: h.tabEventsShort,
      count: counts.events,
      href: '#/hub/events',
    },
    {
      id: 'groups',
      label: h.tabGroups,
      shortLabel: h.tabGroups,
      count: counts.groups,
      href: '#/hub/groups',
    },
  ];

  return (
    <section className="hub-intro">
      <div className="hub-wrap">
        <div className="hub-intro__top">
          <p className="hub-intro__eyebrow">{h.eyebrow}</p>
          <p className="hub-archive-pill">
            <Archive size={14} aria-hidden="true" />
            <span>
              {h.sourceTag} · <strong>{formattedExtractedAt}</strong>
            </span>
          </p>
        </div>

        <h1 className="hub-intro__title">{title}</h1>
        <p className="hub-intro__lead">{lead}</p>

        <form
          className="hub-search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
          }}
        >
          <label className="sr-only" htmlFor="hub-search-input">
            {h.searchLabel}
          </label>
          <Search size={18} className="hub-search__icon" aria-hidden="true" />
          <input
            id="hub-search-input"
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={searchPlaceholder}
            autoComplete="off"
            spellCheck={false}
            className="hub-search__input"
          />
          {query && (
            <button
              type="button"
              className="hub-search__clear"
              onClick={() => onQueryChange('')}
              aria-label={h.clearSearch}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </form>

        <nav className="hub-tabs" aria-label={h.tabsAria}>
          <ul className="hub-tabs__list" role="list">
            {tabs.map((tab) => {
              const current = activeTab === tab.id;
              return (
                <li key={tab.id}>
                  <a
                    href={tab.href}
                    aria-current={current ? 'page' : undefined}
                    className={`hub-tabs__tab ${current ? 'is-active' : ''}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onTabSelect(tab.id);
                    }}
                  >
                    <span className="hidden sm:inline">{tab.label}</span>
                    <span className="sm:hidden">{tab.shortLabel}</span>
                    <span className="hub-tabs__count">{tab.count}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </section>
  );
}
