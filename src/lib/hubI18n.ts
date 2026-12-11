import type { Language } from '../i18n/translations';
import type {
  HubAttachment,
  HubDetailItem,
  HubGroup,
  HubIndexItem,
} from '../types/hub';

export interface ResolvedHubItemFields {
  title: string;
  summary: string;
  eventDate: string;
  location: string;
  isTranslated: boolean;
}

export interface ResolvedHubDetailFields extends ResolvedHubItemFields {
  bodyHtml: string;
  markdown: string;
  attachments: HubAttachment[];
}

export interface ResolvedHubGroupFields {
  name: string;
  description: string;
  descriptionHtml: string;
  location: string;
  isTranslated: boolean;
}

export function getLocalizedItemFields(
  item: Pick<HubIndexItem, 'title' | 'summary' | 'eventDate' | 'location' | 'lang' | 'translations'>,
  lang: Language,
  showOriginal = false,
): ResolvedHubItemFields {
  const tr = showOriginal ? undefined : item.translations?.[lang];
  if (!tr) {
    return {
      title: item.title,
      summary: item.summary,
      eventDate: item.eventDate,
      location: item.location,
      isTranslated: false,
    };
  }
  const title = tr.title || item.title;
  const summary = tr.summary || item.summary;
  const eventDate = tr.eventDate ?? item.eventDate;
  const location = tr.location ?? item.location;
  const changed =
    title !== item.title ||
    summary !== item.summary ||
    eventDate !== item.eventDate ||
    location !== item.location;

  return {
    title,
    summary,
    eventDate,
    location,
    isTranslated: !showOriginal && item.lang !== lang && changed,
  };
}

export function getLocalizedDetailFields(
  detail: HubDetailItem,
  lang: Language,
  showOriginal = false,
): ResolvedHubDetailFields {
  const tr = showOriginal ? undefined : detail.translations?.[lang];
  if (!tr) {
    return {
      title: detail.title,
      summary: detail.summary,
      eventDate: detail.eventDate,
      location: detail.location,
      bodyHtml: detail.bodyHtml,
      markdown: detail.markdown,
      attachments: detail.attachments,
      isTranslated: false,
    };
  }

  const title = tr.title || detail.title;
  const summary = tr.summary || detail.summary;
  const eventDate = tr.eventDate ?? detail.eventDate;
  const location = tr.location ?? detail.location;
  const bodyHtml = typeof tr.bodyHtml === 'string' && tr.bodyHtml ? tr.bodyHtml : detail.bodyHtml;
  const markdown = tr.markdown || detail.markdown;
  const attachments = detail.attachments.map((att) => ({
    ...att,
    title: tr.attachments?.[att.url] || att.title,
  }));

  const changed =
    title !== detail.title ||
    bodyHtml !== detail.bodyHtml ||
    summary !== detail.summary;

  return {
    title,
    summary,
    eventDate,
    location,
    bodyHtml,
    markdown,
    attachments,
    isTranslated: !showOriginal && (detail.lang !== lang || changed) && changed,
  };
}

export function getLocalizedGroupFields(
  group: HubGroup,
  lang: Language,
  showOriginal = false,
): ResolvedHubGroupFields {
  const tr = showOriginal ? undefined : group.translations?.[lang];
  if (!tr) {
    return {
      name: group.name,
      description: group.description,
      descriptionHtml: group.descriptionHtml,
      location: group.location,
      isTranslated: false,
    };
  }
  const name = tr.name || group.name;
  const description = tr.description || group.description;
  const descriptionHtml = tr.descriptionHtml || group.descriptionHtml;
  const location = tr.location ?? group.location;
  const changed =
    name !== group.name ||
    description !== group.description ||
    descriptionHtml !== group.descriptionHtml;

  return {
    name,
    description,
    descriptionHtml,
    location,
    isTranslated: !showOriginal && changed,
  };
}

export function getLocalizedGroupName(
  groups: HubGroup[],
  groupRef: { id: string; name: string } | null | undefined,
  lang: Language,
): string {
  if (!groupRef) return '';
  const match = groups.find((g) => g.id === groupRef.id);
  return match?.translations?.[lang]?.name || groupRef.name;
}
