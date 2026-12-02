import type { Language } from '../i18n/translations';
import type { HubDetailItem, LocalizedLabel } from '../types/hub';

const detailCache = new Map<string, HubDetailItem>();

const LOCALE_MAP: Record<Language, string> = {
  fr: 'fr-CH',
  en: 'en-GB',
  es: 'es-ES',
};

export function resolveAssetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path) || path.startsWith('data:')) {
    return path;
  }
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}

export function getLocalizedLabel(label: LocalizedLabel | undefined, lang: Language, fallback = ''): string {
  if (!label) return fallback;
  return label[lang] || label.fr || label.en || label.es || fallback;
}

export function formatHubDate(isoDate: string, fallbackDisplay: string, lang: Language): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return fallbackDisplay || '';
  }
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return fallbackDisplay || isoDate;
  try {
    return new Intl.DateTimeFormat(LOCALE_MAP[lang], {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return fallbackDisplay || isoDate;
  }
}

/**
 * Restrained badge tone index (1..4) by Drupal typeId so categories remain scannable
 * at a glance without breaking the Swiss monochrome visual hierarchy.
 */
export function getBadgeTone(typeId: string): 't1' | 't2' | 't3' | 't4' {
  switch (typeId) {
    case '1': // Article théorique - publication
    case '240': // Entretien
    case '225': // Rencontre / Campus
      return 't1';
    case '206': // Civic-tech libre
    case '203': // Concepts libres
    case '207': // Méthodologie
    case '224': // Formation
      return 't2';
    case '202': // Discussion ouverte
    case '238': // Mise en réseau
    case '223': // Atelier contributif
    case '222': // Séance de travail
      return 't3';
    default: // 3 Documentation projets, 287 Ressource, 205 Video-Audio, event
      return 't4';
  }
}

export async function fetchHubDetail(id: string): Promise<HubDetailItem> {
  const cached = detailCache.get(id);
  if (cached) return cached;
  const url = resolveAssetUrl(`hub-data/items/${encodeURIComponent(id)}.json`);
  if (!url) throw new Error('Invalid detail URL');
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  const item = (await res.json()) as HubDetailItem;
  detailCache.set(id, item);
  return item;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '0';
    ta.style.left = '0';
    ta.style.width = '1px';
    ta.style.height = '1px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.md') ? filename : `${filename}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Rewrite relative hub-media/ image paths inside sanitized HTML so they resolve
 * cleanly under any Vite BASE_URL (e.g. /open-urbanisme/ or /).
 */
export function rewriteBodyMediaUrls(html: string): string {
  const base = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
  return html.replace(/src="hub-media\//g, `src="${base}/hub-media/`);
}
