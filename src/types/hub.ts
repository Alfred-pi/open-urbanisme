import type { Language } from '../i18n/translations';

export type LocalizedLabel = Record<Language, string>;

export type HubItemKind = 'resource' | 'event';

export type AttachmentKind = 'pdf' | 'image' | 'sheet' | 'doc' | 'slides' | 'archive' | 'file';

export interface HubAttachment {
  title: string;
  url: string;
  ext: string;
  kind: AttachmentKind;
  size: string;
}

export interface HubGroupRef {
  id: string;
  name: string;
  slug: string;
}

export interface HubGroup {
  id: string;
  slug: string;
  name: string;
  description: string;
  descriptionHtml: string;
  location: string;
  heroImage: string | null;
  sourceUrl: string;
  resourceCount: number;
  eventCount: number;
}

export interface HubBaseItem {
  id: string;
  slug: string;
  kind: HubItemKind;
  title: string;
  typeId: string;
  typeLabel: LocalizedLabel;
  author: string;
  date: string;
  dateDisplay: string;
  year: string;
  eventDate: string;
  location: string;
  group: HubGroupRef | null;
  lang: Language;
  domains: string[];
  themes: string[];
  tags: string[];
  heroImage: string | null;
  summary: string;
  attachmentCount: number;
  sourceUrl: string;
}

export interface HubIndexItem extends HubBaseItem {
  searchText: string;
}

export interface HubDetailItem extends HubBaseItem {
  bodyHtml: string;
  attachments: HubAttachment[];
  markdown: string;
}

export interface HubTaxonomies {
  topicTypes: Record<string, LocalizedLabel>;
  eventTypes: Record<string, LocalizedLabel>;
  domains: Record<string, LocalizedLabel>;
  themes: Record<string, LocalizedLabel>;
}

export interface HubIndexData {
  extractedAt: string;
  source: string;
  stats: {
    resources: number;
    events: number;
    groups: number;
    attachments: number;
  };
  taxonomies: HubTaxonomies;
  groups: HubGroup[];
  resources: HubIndexItem[];
  events: HubIndexItem[];
}

export type HubSortOrder = 'date-desc' | 'date-asc' | 'title-asc';

export type HubFacetGroup = 'type' | 'domain' | 'theme' | 'group' | 'lang' | 'year';

export interface HubFilterState {
  q: string;
  sort: HubSortOrder;
  type: string[];
  domain: string[];
  theme: string[];
  group: string[];
  lang: string[];
  year: string[];
}
