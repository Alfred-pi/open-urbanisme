import {
  BookOpen,
  Calendar,
  Code2,
  FileText,
  FolderOpen,
  MapPin,
  MessageSquare,
  Paperclip,
  Users,
  Video,
} from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  formatHubDate,
  getBadgeTone,
  getLocalizedLabel,
  resolveAssetUrl,
} from '../../lib/hubHelpers';
import {
  getLocalizedGroupFields,
  getLocalizedGroupName,
  getLocalizedItemFields,
} from '../../lib/hubI18n';
import type {
  HubFacetGroup,
  HubGroup,
  HubIndexItem,
  HubTaxonomies,
} from '../../types/hub';

function TypeGlyph({ typeId }: { typeId: string }) {
  switch (typeId) {
    case '1':
      return <BookOpen size={20} strokeWidth={1.6} aria-hidden="true" />;
    case '206':
      return <Code2 size={20} strokeWidth={1.6} aria-hidden="true" />;
    case '202':
      return <MessageSquare size={20} strokeWidth={1.6} aria-hidden="true" />;
    case '205':
      return <Video size={20} strokeWidth={1.6} aria-hidden="true" />;
    case '3':
      return <FolderOpen size={20} strokeWidth={1.6} aria-hidden="true" />;
    default:
      return <FileText size={20} strokeWidth={1.6} aria-hidden="true" />;
  }
}

interface ResourceCardProps {
  item: HubIndexItem;
  groups: HubGroup[];
  taxonomies: HubTaxonomies;
  onSelectFacet: (group: HubFacetGroup, value: string) => void;
}

export function ResourceCard({ item, groups, taxonomies, onSelectFacet }: ResourceCardProps) {
  const { lang: language, t } = useLanguage();
  const h = t.hub;
  const imgUrl = resolveAssetUrl(item.heroImage);
  const typeText = getLocalizedLabel(item.typeLabel, language);
  const tone = getBadgeTone(item.typeId);
  const dateText = formatHubDate(item.date, item.dateDisplay, language);
  const detailHref = `#/hub/resources/${encodeURIComponent(item.slug)}`;
  const loc = getLocalizedItemFields(item, language);
  const groupName = getLocalizedGroupName(groups, item.group, language);

  return (
    <li className="hub-card" id={`r-${item.id}`}>
      <div className="hub-card__head">
        <a href={detailHref} className="hub-thumb" tabIndex={-1} aria-hidden="true">
          {imgUrl ? (
            <img src={imgUrl} alt="" loading="lazy" width={160} height={160} />
          ) : (
            <span className="hub-thumb__fallback">
              <TypeGlyph typeId={item.typeId} />
              <span className="hub-thumb__lang">{item.lang.toUpperCase()}</span>
            </span>
          )}
        </a>

        <div className="hub-card__meta">
          <span className={`hub-badge hub-badge--${tone}`}>{typeText}</span>
          {dateText && <time dateTime={item.date}>{dateText}</time>}
          {item.author && <span className="hub-card__author">{item.author}</span>}
        </div>
      </div>

      <h3 className="hub-card__title">
        <a href={detailHref}>{loc.title}</a>
      </h3>

      {loc.summary && <p className="hub-card__summary">{loc.summary}</p>}

      <div className="hub-card__footer">
        {(item.domains.length > 0 || item.themes.length > 0 || item.group || item.attachmentCount > 0) && (
          <ul className="hub-chips" aria-label={h.taxonomiesAria}>
            {item.domains.map((did) => {
              const label = getLocalizedLabel(taxonomies.domains[did], language, did);
              return (
                <li key={`d-${did}`}>
                  <button
                    type="button"
                    className="hub-chip hub-chip--domain"
                    onClick={() => onSelectFacet('domain', did)}
                  >
                    {label}
                  </button>
                </li>
              );
            })}
            {item.themes.map((tid) => {
              const label = getLocalizedLabel(taxonomies.themes[tid], language, tid);
              return (
                <li key={`t-${tid}`}>
                  <button
                    type="button"
                    className="hub-chip"
                    onClick={() => onSelectFacet('theme', tid)}
                  >
                    {label}
                  </button>
                </li>
              );
            })}
            {item.group && (
              <li>
                <button
                  type="button"
                  className="hub-chip hub-chip--group"
                  onClick={() => onSelectFacet('group', item.group!.id)}
                >
                  <Users size={11} aria-hidden="true" />
                  <span>{groupName}</span>
                </button>
              </li>
            )}
            {item.attachmentCount > 0 && (
              <li>
                <span className="hub-chip hub-chip--att">
                  <Paperclip size={11} aria-hidden="true" />
                  <span>
                    {item.attachmentCount}{' '}
                    {item.attachmentCount > 1 ? h.filesPlural : h.filesSingular}
                  </span>
                </span>
              </li>
            )}
          </ul>
        )}
      </div>
    </li>
  );
}

interface EventCardProps {
  item: HubIndexItem;
  groups: HubGroup[];
  taxonomies: HubTaxonomies;
  onSelectFacet: (group: HubFacetGroup, value: string) => void;
}

export function EventCard({ item, groups, taxonomies, onSelectFacet }: EventCardProps) {
  const { lang: language, t } = useLanguage();
  const h = t.hub;
  const imgUrl = resolveAssetUrl(item.heroImage);
  const typeText = getLocalizedLabel(item.typeLabel, language);
  const tone = getBadgeTone(item.typeId);
  const loc = getLocalizedItemFields(item, language);
  const whenText = loc.eventDate || formatHubDate(item.date, item.dateDisplay, language);
  const detailHref = `#/hub/events/${encodeURIComponent(item.slug)}`;
  const groupName = getLocalizedGroupName(groups, item.group, language);

  return (
    <li className="hub-card hub-card--event" id={`e-${item.id}`}>
      <div className="hub-card__head">
        <a href={detailHref} className="hub-thumb" tabIndex={-1} aria-hidden="true">
          {imgUrl ? (
            <img src={imgUrl} alt="" loading="lazy" width={160} height={160} />
          ) : (
            <span className="hub-thumb__fallback">
              <Calendar size={20} strokeWidth={1.6} aria-hidden="true" />
              <span className="hub-thumb__lang">{item.year || 'OUF'}</span>
            </span>
          )}
        </a>

        <div className="hub-card__meta">
          <span className={`hub-badge hub-badge--${tone}`}>{typeText}</span>
          {whenText && (
            <span className="hub-card__when">
              <Calendar size={13} aria-hidden="true" />
              <time dateTime={item.date}>{whenText}</time>
            </span>
          )}
        </div>
      </div>

      <h3 className="hub-card__title">
        <a href={detailHref}>{loc.title}</a>
      </h3>

      {loc.location && (
        <p className="hub-card__where">
          <MapPin size={14} aria-hidden="true" />
          <span>{loc.location}</span>
        </p>
      )}

      {loc.summary && <p className="hub-card__summary">{loc.summary}</p>}

      <div className="hub-card__footer">
        <ul className="hub-chips" aria-label={h.taxonomiesAria}>
          {item.domains.map((did) => (
            <li key={`d-${did}`}>
              <button
                type="button"
                className="hub-chip hub-chip--domain"
                onClick={() => onSelectFacet('domain', did)}
              >
                {getLocalizedLabel(taxonomies.domains[did], language, did)}
              </button>
            </li>
          ))}
          {item.themes.map((tid) => (
            <li key={`t-${tid}`}>
              <button
                type="button"
                className="hub-chip"
                onClick={() => onSelectFacet('theme', tid)}
              >
                {getLocalizedLabel(taxonomies.themes[tid], language, tid)}
              </button>
            </li>
          ))}
          {item.group && (
            <li>
              <a
                href={`#/hub/groups/${encodeURIComponent(item.group.slug)}`}
                className="hub-chip hub-chip--group"
              >
                <Users size={11} aria-hidden="true" />
                <span>{groupName}</span>
              </a>
            </li>
          )}
        </ul>
      </div>
    </li>
  );
}

interface GroupCardProps {
  group: HubGroup;
}

export function GroupCard({ group }: GroupCardProps) {
  const { lang: language, t } = useLanguage();
  const h = t.hub;
  const imgUrl = resolveAssetUrl(group.heroImage);
  const href = `#/hub/groups/${encodeURIComponent(group.slug)}`;
  const loc = getLocalizedGroupFields(group, language);

  return (
    <li className="hub-group-card">
      <a href={href} className="hub-group-card__media" tabIndex={-1} aria-hidden="true">
        {imgUrl ? (
          <img src={imgUrl} alt="" loading="lazy" />
        ) : (
          <div className="hub-group-card__placeholder">
            <Users size={28} strokeWidth={1.5} />
          </div>
        )}
      </a>

      <div className="hub-group-card__body">
        <div className="hub-group-card__stats">
          <span>
            {group.resourceCount}{' '}
            {group.resourceCount > 1 ? h.resourcePlural : h.resourceSingular}
          </span>
          {group.eventCount > 0 && (
            <span>
              · {group.eventCount}{' '}
              {group.eventCount > 1 ? h.eventPlural : h.eventSingular}
            </span>
          )}
        </div>

        <h3 className="hub-card__title">
          <a href={href}>{loc.name}</a>
        </h3>

        {loc.description && (
          <p className="hub-card__summary">{loc.description}</p>
        )}

        <div className="hub-group-card__foot">
          <a href={href} className="hub-group-card__cta">
            {h.openGroup}
          </a>
        </div>
      </div>
    </li>
  );
}
