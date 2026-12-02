import { ArrowLeft, ExternalLink, Filter, Users } from 'lucide-react';
import { useEffect } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import { resolveAssetUrl, rewriteBodyMediaUrls } from '../../lib/hubHelpers';
import { navigateToHash } from '../../lib/router';
import type { HubFacetGroup, HubIndexData } from '../../types/hub';
import { EventCard, ResourceCard } from './HubCards';

interface HubGroupDetailPageProps {
  data: HubIndexData;
  slug: string;
}

export function HubGroupDetailPage({ data, slug }: HubGroupDetailPageProps) {
  const { t } = useLanguage();
  const h = t.hub;

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [slug]);

  const group = data.groups.find((g) => g.slug === slug || g.id === slug);

  if (!group) {
    return (
      <div className="hub-page">
        <div className="hub-wrap hub-detail">
          <div className="hub-empty">
            <p className="hub-empty__title">{h.notFoundTitle}</p>
            <p className="hub-empty__hint">{h.notFoundHint}</p>
            <a href="#/hub/groups" className="hub-btn hub-btn--primary">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>{h.tabGroups}</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  const groupResources = data.resources.filter((r) => r.group?.id === group.id);
  const groupEvents = data.events.filter((e) => e.group?.id === group.id);
  const heroUrl = resolveAssetUrl(group.heroImage);

  const handleSelectResourceFacet = (facet: HubFacetGroup, value: string) => {
    navigateToHash(`#/hub?${facet}=${encodeURIComponent(value)}`);
  };

  const handleSelectEventFacet = (facet: HubFacetGroup, value: string) => {
    navigateToHash(`#/hub/events?${facet}=${encodeURIComponent(value)}`);
  };

  return (
    <div className="hub-page">
      <div className="hub-wrap hub-group-detail">
        <div className="hub-detail__topbar">
          <a href="#/hub/groups" className="hub-back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{h.backToGroups}</span>
          </a>

          <nav className="hub-breadcrumb" aria-label={h.breadcrumbAria}>
            <ol role="list">
              <li>
                <a href="#/hub">{h.hubBreadcrumb}</a>
              </li>
              <li>
                <a href="#/hub/groups">{h.tabGroups}</a>
              </li>
              <li>
                <span>{group.name}</span>
              </li>
            </ol>
          </nav>
        </div>

        <header className="hub-group-hero">
          <div className="hub-group-hero__content">
            <span className="hub-badge hub-badge--t4">
              <Users size={12} aria-hidden="true" />
              <span>{h.groupBadge}</span>
            </span>

            <h1 className="hub-article__title">{group.name}</h1>

            <p className="hub-group-hero__stats">
              <span>
                {groupResources.length}{' '}
                {groupResources.length <= 1 ? h.resourceSingular : h.resourcePlural}
              </span>
              <span>
                · {groupEvents.length}{' '}
                {groupEvents.length <= 1 ? h.eventSingular : h.eventPlural}
              </span>
            </p>

            {group.descriptionHtml ? (
              <div
                className="hub-prose hub-prose--compact"
                dangerouslySetInnerHTML={{ __html: rewriteBodyMediaUrls(group.descriptionHtml) }}
              />
            ) : (
              group.description && <p className="hub-intro__lead">{group.description}</p>
            )}

            <div className="hub-actions">
              {groupResources.length > 0 && (
                <a
                  href={`#/hub?group=${encodeURIComponent(group.id)}`}
                  className="hub-btn hub-btn--primary"
                >
                  <Filter size={14} aria-hidden="true" />
                  <span>{h.filterInHub}</span>
                </a>
              )}
              <a
                href={group.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hub-btn hub-btn--subtle"
              >
                <ExternalLink size={14} aria-hidden="true" />
                <span>{h.viewSource}</span>
              </a>
            </div>
          </div>

          {heroUrl && (
            <div className="hub-group-hero__image">
              <img src={heroUrl} alt={group.name} />
            </div>
          )}
        </header>

        {groupResources.length > 0 && (
          <section className="hub-group-items">
            <h2 className="hub-section-heading">
              {h.tabResources}{' '}
              <span className="hub-section-heading__count">{groupResources.length}</span>
            </h2>
            <ul className="hub-grid" role="list">
              {groupResources.map((item) => (
                <ResourceCard
                  key={item.id}
                  item={item}
                  taxonomies={data.taxonomies}
                  onSelectFacet={handleSelectResourceFacet}
                />
              ))}
            </ul>
          </section>
        )}

        {groupEvents.length > 0 && (
          <section className="hub-group-items">
            <h2 className="hub-section-heading">
              {h.tabEventsLong}{' '}
              <span className="hub-section-heading__count">{groupEvents.length}</span>
            </h2>
            <ul className="hub-grid" role="list">
              {groupEvents.map((item) => (
                <EventCard
                  key={item.id}
                  item={item}
                  taxonomies={data.taxonomies}
                  onSelectFacet={handleSelectEventFacet}
                />
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
