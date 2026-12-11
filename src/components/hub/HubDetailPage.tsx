import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  Languages,
  Link2,
  MapPin,
  Presentation,
  User,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  copyToClipboard,
  downloadMarkdownFile,
  fetchHubDetail,
  formatHubDate,
  getBadgeTone,
  getLocalizedLabel,
  resolveAssetUrl,
  rewriteBodyMediaUrls,
} from '../../lib/hubHelpers';
import {
  getLocalizedDetailFields,
  getLocalizedGroupName,
  getLocalizedItemFields,
} from '../../lib/hubI18n';
import type {
  AttachmentKind,
  HubDetailItem,
  HubIndexData,
  HubIndexItem,
  HubItemKind,
} from '../../types/hub';

interface HubDetailPageProps {
  data: HubIndexData;
  kind: HubItemKind;
  slug: string;
  backHash: string;
}

function AttachmentIcon({ kind }: { kind: AttachmentKind }) {
  switch (kind) {
    case 'pdf':
    case 'doc':
      return <FileText size={18} aria-hidden="true" />;
    case 'image':
      return <FileImage size={18} aria-hidden="true" />;
    case 'sheet':
      return <FileSpreadsheet size={18} aria-hidden="true" />;
    case 'slides':
      return <Presentation size={18} aria-hidden="true" />;
    case 'archive':
      return <FileArchive size={18} aria-hidden="true" />;
    default:
      return <File size={18} aria-hidden="true" />;
  }
}

export function HubDetailPage({ data, kind, slug, backHash }: HubDetailPageProps) {
  const { lang: language, t } = useLanguage();
  const h = t.hub;

  const list = kind === 'event' ? data.events : data.resources;
  const itemIndex = list.findIndex((entry) => entry.slug === slug || entry.id === slug);
  const summaryItem: HubIndexItem | undefined = itemIndex >= 0 ? list[itemIndex] : undefined;
  const prevItem = itemIndex > 0 ? list[itemIndex - 1] : undefined;
  const nextItem = itemIndex >= 0 && itemIndex < list.length - 1 ? list[itemIndex + 1] : undefined;

  const [detail, setDetail] = useState<HubDetailItem | null>(null);
  const [loading, setLoading] = useState(Boolean(summaryItem));
  const [error, setError] = useState<string | null>(summaryItem ? null : 'not_found');
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showColorHero, setShowColorHero] = useState(false);
  const [mdFallback, setMdFallback] = useState(false);
  const [originalKey, setOriginalKey] = useState<string | null>(null);
  const viewKey = `${language}:${slug}`;
  const showOriginal = originalKey === viewKey;

  useEffect(() => {
    window.scrollTo({ top: 0 });
    if (!summaryItem) return;

    let cancelled = false;
    fetchHubDetail(summaryItem.id)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'load_error');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [summaryItem]);

  const listHref = backHash || (kind === 'event' ? '#/hub/events' : '#/hub');
  const sectionLabel = kind === 'event' ? h.tabEventsShort : h.tabResources;
  const routePrefix = kind === 'event' ? '#/hub/events/' : '#/hub/resources/';

  if (!summaryItem) {
    return (
      <div className="hub-page">
        <div className="hub-wrap hub-detail">
          <div className="hub-empty">
            <p className="hub-empty__title">{h.notFoundTitle}</p>
            <p className="hub-empty__hint">{h.notFoundHint}</p>
            <a href={listHref} className="hub-btn hub-btn--primary">
              <ArrowLeft size={15} aria-hidden="true" />
              <span>{h.backToHub}</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  const item = detail || summaryItem;
  const resolvedItem = detail
    ? getLocalizedDetailFields(detail, language, showOriginal)
    : getLocalizedItemFields(summaryItem, language, showOriginal);
  const canToggleOriginal = detail
    ? getLocalizedDetailFields(detail, language, false).isTranslated
    : getLocalizedItemFields(summaryItem, language, false).isTranslated;
  const typeText = getLocalizedLabel(item.typeLabel, language);
  const tone = getBadgeTone(item.typeId);
  const formattedDate = formatHubDate(item.date, item.dateDisplay, language);
  const heroImgUrl = resolveAssetUrl(item.heroImage);
  const activeBodyHtml = detail ? (resolvedItem as ReturnType<typeof getLocalizedDetailFields>).bodyHtml : '';
  const activeMarkdown = detail ? (resolvedItem as ReturnType<typeof getLocalizedDetailFields>).markdown : '';
  const activeAttachments = detail
    ? (resolvedItem as ReturnType<typeof getLocalizedDetailFields>).attachments
    : [];
  const renderedBody = activeBodyHtml ? rewriteBodyMediaUrls(activeBodyHtml) : '';
  const localizedGroupName = getLocalizedGroupName(data.groups, item.group, language);
  const prevTitle = prevItem ? getLocalizedItemFields(prevItem, language).title : '';
  const nextTitle = nextItem ? getLocalizedItemFields(nextItem, language).title : '';

  const handleCopyMarkdown = async () => {
    if (!activeMarkdown) return;
    const ok = await copyToClipboard(activeMarkdown);
    if (ok) {
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2500);
    } else {
      setMdFallback(true);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!activeMarkdown) return;
    downloadMarkdownFile(`${item.slug}-${showOriginal ? item.lang : language}.md`, activeMarkdown);
  };

  const handleCopyLink = async () => {
    const ok = await copyToClipboard(window.location.href);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  return (
    <div className="hub-page">
      <div className="hub-wrap hub-detail">
        {/* Top bar: back button + breadcrumb */}
        <div className="hub-detail__topbar">
          <a href={listHref} className="hub-back-link">
            <ArrowLeft size={15} aria-hidden="true" />
            <span>{h.backToHub}</span>
          </a>

          <nav className="hub-breadcrumb" aria-label={h.breadcrumbAria}>
            <ol role="list">
              <li>
                <a href="#/hub">{h.hubBreadcrumb}</a>
              </li>
              <li>
                <a href={kind === 'event' ? '#/hub/events' : '#/hub'}>{sectionLabel}</a>
              </li>
              <li>
                <a
                  href={`${kind === 'event' ? '#/hub/events' : '#/hub'}?type=${encodeURIComponent(item.typeId)}`}
                >
                  {typeText}
                </a>
              </li>
            </ol>
          </nav>
        </div>

        <article className="hub-article">
          <header className="hub-article__header">
            <div className="hub-article__badges">
              <a
                href={`${kind === 'event' ? '#/hub/events' : '#/hub'}?type=${encodeURIComponent(item.typeId)}`}
                className={`hub-badge hub-badge--${tone}`}
              >
                {typeText}
              </a>
              <span className="hub-lang-tag">
                {resolvedItem.isTranslated
                  ? h.translatedFrom.replace('{lang}', item.lang.toUpperCase())
                  : item.lang.toUpperCase()}
              </span>
            </div>

            <h1 className="hub-article__title">{resolvedItem.title}</h1>

            <dl className="hub-meta-list">
              {item.author && (
                <div className="hub-meta-item">
                  <dt className="sr-only">{h.metaAuthor}</dt>
                  <dd>
                    <User size={15} aria-hidden="true" />
                    <span>{item.author}</span>
                  </dd>
                </div>
              )}

              {(resolvedItem.eventDate || formattedDate) && (
                <div className="hub-meta-item">
                  <dt className="sr-only">{h.metaDate}</dt>
                  <dd>
                    <Calendar size={15} aria-hidden="true" />
                    <time dateTime={item.date}>{resolvedItem.eventDate || formattedDate}</time>
                  </dd>
                </div>
              )}

              {resolvedItem.location && (
                <div className="hub-meta-item">
                  <dt className="sr-only">{h.metaLocation}</dt>
                  <dd>
                    <MapPin size={15} aria-hidden="true" />
                    <span>{resolvedItem.location}</span>
                  </dd>
                </div>
              )}

              {item.group && (
                <div className="hub-meta-item">
                  <dt className="sr-only">{h.metaGroup}</dt>
                  <dd>
                    <Users size={15} aria-hidden="true" />
                    <a href={`#/hub/groups/${encodeURIComponent(item.group.slug)}`}>
                      {localizedGroupName}
                    </a>
                  </dd>
                </div>
              )}
            </dl>

            {/* Actions bar (matching hub.openbusiness.world) */}
            <div className="hub-actions">
              {canToggleOriginal && (
                <button
                  type="button"
                  className="hub-btn"
                  onClick={() => setOriginalKey(showOriginal ? null : viewKey)}
                >
                  <Languages size={15} aria-hidden="true" />
                  <span>
                    {showOriginal
                      ? h.viewTranslation
                      : h.viewOriginal.replace('{lang}', item.lang.toUpperCase())}
                  </span>
                </button>
              )}

              <button
                type="button"
                className="hub-btn"
                disabled={!activeMarkdown}
                onClick={handleCopyMarkdown}
              >
                {copiedMd ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                <span>{copiedMd ? h.copied : h.copyMarkdown}</span>
              </button>

              <button
                type="button"
                className="hub-btn"
                disabled={!activeMarkdown}
                onClick={handleDownloadMarkdown}
              >
                <Download size={15} aria-hidden="true" />
                <span>{h.downloadMarkdown}</span>
              </button>

              <button type="button" className="hub-btn" onClick={handleCopyLink}>
                {copiedLink ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
                <span>{copiedLink ? h.copied : h.copyLink}</span>
              </button>

              <a
                href={item.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hub-btn hub-btn--subtle"
              >
                <ExternalLink size={14} aria-hidden="true" />
                <span>{h.viewSource}</span>
              </a>
            </div>

            {mdFallback && activeMarkdown && (
              <div className="hub-md-fallback">
                <p>{h.copyFallbackHint}</p>
                <textarea readOnly value={activeMarkdown} rows={8} onFocus={(e) => e.currentTarget.select()} />
              </div>
            )}
          </header>

          {/* Hero illustration */}
          {heroImgUrl && (
            <figure className="hub-article__hero">
              <img
                src={heroImgUrl}
                alt={resolvedItem.title}
                className={showColorHero ? 'is-color' : 'is-bw'}
              />
              <button
                type="button"
                className="hub-hero-toggle"
                onClick={() => setShowColorHero((v) => !v)}
              >
                <Eye size={13} aria-hidden="true" />
                <span>{showColorHero ? h.viewMonochrome : h.viewOriginalColor}</span>
              </button>
            </figure>
          )}

          {/* Body content */}
          <div className="hub-article__body">
            {loading ? (
              <div className="hub-skeleton" aria-busy="true">
                <div className="hub-skeleton__line w-11/12" />
                <div className="hub-skeleton__line w-full" />
                <div className="hub-skeleton__line w-4/5" />
                <div className="hub-skeleton__line w-9/12" />
              </div>
            ) : error ? (
              <p className="hub-error-note">{h.loadError}</p>
            ) : renderedBody ? (
              <div
                className="hub-prose"
                dangerouslySetInnerHTML={{ __html: renderedBody }}
              />
            ) : (
              <p className="hub-empty-body">{h.noBodyContent}</p>
            )}
          </div>

          {/* Attachments section (matching hub.openbusiness.world) */}
          {activeAttachments.length > 0 && (
            <section className="hub-attachments" aria-labelledby="hub-attachments-heading">
              <h2 id="hub-attachments-heading" className="hub-section-heading">
                {h.attachmentsHeading}{' '}
                <span className="hub-section-heading__count">{activeAttachments.length}</span>
              </h2>
              <ul className="hub-attachments__list" role="list">
                {activeAttachments.map((att) => (
                  <li key={att.url}>
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hub-attachment"
                    >
                      <span className="hub-attachment__icon">
                        <AttachmentIcon kind={att.kind} />
                      </span>
                      <span className="hub-attachment__info">
                        <span className="hub-attachment__title">{att.title}</span>
                        <span className="hub-attachment__meta">
                          {att.ext.toUpperCase()}
                          {att.size ? ` · ${att.size}` : ''}
                        </span>
                      </span>
                      <Download size={16} className="hub-attachment__dl" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Taxonomies footer */}
          {(item.domains.length > 0 || item.themes.length > 0 || item.group) && (
            <footer className="hub-article__taxonomies">
              {item.domains.length > 0 && (
                <div className="hub-tax-group">
                  <span className="hub-tax-group__label">{h.facetDomain}</span>
                  <ul className="hub-chips" role="list">
                    {item.domains.map((did) => (
                      <li key={did}>
                        <a
                          href={`${kind === 'event' ? '#/hub/events' : '#/hub'}?domain=${encodeURIComponent(did)}`}
                          className="hub-chip hub-chip--domain"
                        >
                          {getLocalizedLabel(data.taxonomies.domains[did], language, did)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {item.themes.length > 0 && (
                <div className="hub-tax-group">
                  <span className="hub-tax-group__label">{h.facetTheme}</span>
                  <ul className="hub-chips" role="list">
                    {item.themes.map((tid) => (
                      <li key={tid}>
                        <a
                          href={`${kind === 'event' ? '#/hub/events' : '#/hub'}?theme=${encodeURIComponent(tid)}`}
                          className="hub-chip"
                        >
                          {getLocalizedLabel(data.taxonomies.themes[tid], language, tid)}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {item.group && (
                <div className="hub-tax-group">
                  <span className="hub-tax-group__label">{h.facetGroup}</span>
                  <ul className="hub-chips" role="list">
                    <li>
                      <a
                        href={`#/hub/groups/${encodeURIComponent(item.group.slug)}`}
                        className="hub-chip hub-chip--group"
                      >
                        <Users size={12} aria-hidden="true" />
                        <span>{localizedGroupName}</span>
                      </a>
                    </li>
                  </ul>
                </div>
              )}
            </footer>
          )}
        </article>

        {/* Chronological Prev / Next navigation */}
        {(prevItem || nextItem) && (
          <nav className="hub-pager" aria-label={h.pagerAria}>
            {prevItem ? (
              <a
                href={`${routePrefix}${encodeURIComponent(prevItem.slug)}`}
                className="hub-pager__link hub-pager__link--prev"
              >
                <span className="hub-pager__dir">
                  <ArrowLeft size={14} aria-hidden="true" />
                  <span>{h.newerItem}</span>
                </span>
                <span className="hub-pager__title">{prevTitle}</span>
              </a>
            ) : (
              <div />
            )}

            {nextItem ? (
              <a
                href={`${routePrefix}${encodeURIComponent(nextItem.slug)}`}
                className="hub-pager__link hub-pager__link--next"
              >
                <span className="hub-pager__dir">
                  <span>{h.olderItem}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </span>
                <span className="hub-pager__title">{nextTitle}</span>
              </a>
            ) : (
              <div />
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
