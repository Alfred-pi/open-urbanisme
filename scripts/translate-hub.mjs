#!/usr/bin/env node
/**
 * Translates all Open Urbanism Hub content (taxonomies, groups, resources, events,
 * and article bodies) into EN, FR, and ES using Infomaniak AI (Switzerland).
 *
 * Output:
 * - Updates src/data/hub-index.json with complete FR/EN/ES taxonomies and per-item/group translations
 * - Updates public/hub-data/items/<id>.json with per-language title, summary, eventDate,
 *   location, bodyHtml, markdown, and human-readable attachment titles.
 *
 * Usage:
 *   node scripts/translate-hub.mjs                # translate missing entries (resumable)
 *   node scripts/translate-hub.mjs --force        # re-translate everything
 *   node scripts/translate-hub.mjs --only 172,180 # test on specific item IDs
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const INDEX_PATH = join(ROOT, 'src/data/hub-index.json');
const ITEMS_DIR = join(ROOT, 'public/hub-data/items');

const MODEL = 'mistralai/Mistral-Small-4-119B-2603';
const LANGS = ['en', 'fr', 'es'];
const CONCURRENCY = 6;

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const onlyIdx = args.indexOf('--only');
const ONLY_IDS = onlyIdx >= 0 && args[onlyIdx + 1]
  ? new Set(args[onlyIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
  : null;
const onlyGroupsIdx = args.indexOf('--only-groups');
const ONLY_GROUPS = onlyGroupsIdx >= 0 && args[onlyGroupsIdx + 1]
  ? new Set(args[onlyGroupsIdx + 1].split(',').map((s) => s.trim()).filter(Boolean))
  : null;

function loadEnv(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
    if (m) out[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return out;
}

const envPath = join(homedir(), '.secrets/infomaniak-ai.env');
const env = loadEnv(envPath);
const API_URL = env.AI_BASE_URL + '/chat/completions';
const API_KEY = env.AI_API_KEY;
if (!API_KEY || !env.AI_BASE_URL) {
  throw new Error(`Missing AI_BASE_URL or AI_API_KEY in ${envPath}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Hand-curated, domain-accurate taxonomy translations (FR / EN / ES)
const TAXONOMIES = {
  topicTypes: {
    '1': {
      fr: 'Article théorique - publication',
      en: 'Theoretical article & publication',
      es: 'Artículo teórico y publicación',
    },
    '3': {
      fr: 'Documentation projets - Références',
      en: 'Project documentation & references',
      es: 'Documentación de proyectos y referencias',
    },
    '206': {
      fr: 'Civic-tech libre et open source pour les territoires',
      en: 'Free & open-source civic tech for territories',
      es: 'Civic-tech libre y de código abierto para territorios',
    },
    '203': {
      fr: "Concepts libres pour l'architecture et l'aménagement",
      en: 'Open concepts for architecture & urban planning',
      es: 'Conceptos libres para la arquitectura y el urbanismo',
    },
    '202': {
      fr: 'Discussion ouverte',
      en: 'Open discussion',
      es: 'Discusión abierta',
    },
    '240': {
      fr: 'Entretien urbanisme ouvert',
      en: 'Open urbanism interview',
      es: 'Entrevista de urbanismo abierto',
    },
    '207': {
      fr: 'Méthodologie et tutoriaux',
      en: 'Methodology & tutorials',
      es: 'Metodología y tutoriales',
    },
    '238': {
      fr: 'Mise en réseau',
      en: 'Networking',
      es: 'Trabajo en red',
    },
    '287': {
      fr: 'Ressource',
      en: 'Resource',
      es: 'Recurso',
    },
    '205': {
      fr: 'Vidéo - Audio',
      en: 'Video & Audio',
      es: 'Vídeo y Audio',
    },
  },
  eventTypes: {
    event: {
      fr: 'Événement',
      en: 'Event',
      es: 'Evento',
    },
    '223': {
      fr: 'Atelier contributif',
      en: 'Contributory workshop',
      es: 'Taller contributivo',
    },
    '224': {
      fr: 'Formation professionnelle',
      en: 'Professional training',
      es: 'Formación profesional',
    },
    '239': {
      fr: 'Masterclass pour les universités',
      en: 'University masterclass',
      es: 'Clase magistral universitaria',
    },
    '225': {
      fr: "Rencontre / Campus des penseurs de l'urbain",
      en: 'Gathering / Urban Thinkers Campus',
      es: 'Encuentro / Campus de pensadores urbanos',
    },
    '222': {
      fr: 'Séance de travail',
      en: 'Working session',
      es: 'Sesión de trabajo',
    },
  },
  domains: {
    '229': {
      fr: 'Enseignement - Formation',
      en: 'Education & Training',
      es: 'Enseñanza y Formación',
    },
    '237': {
      fr: 'Participation - Intelligence collective',
      en: 'Participation & Collective Intelligence',
      es: 'Participación e Inteligencia Colectiva',
    },
    '230': {
      fr: 'Recherche',
      en: 'Research',
      es: 'Investigación',
    },
    '231': {
      fr: 'Urbanisme - Architecture - Aménagement',
      en: 'Urbanism, Architecture & Planning',
      es: 'Urbanismo, Arquitectura y Ordenación',
    },
  },
  themes: {
    '226': { fr: 'Densification', en: 'Densification', es: 'Densificación' },
    '235': { fr: 'Économie locale', en: 'Local economy', es: 'Economía local' },
    '234': { fr: 'Espace public', en: 'Public space', es: 'Espacio público' },
    '232': { fr: 'Identité', en: 'Identity', es: 'Identidad' },
    '228': { fr: 'Mobilités', en: 'Mobility', es: 'Movilidad' },
    '227': { fr: 'Nature', en: 'Nature', es: 'Naturaleza' },
    '236': { fr: 'Transition', en: 'Transition', es: 'Transición' },
    '233': { fr: 'Vie de quartier', en: 'Neighbourhood life', es: 'Vida de barrio' },
  },
};

const MD_LABELS = {
  fr: {
    type: 'Type',
    date: 'Date',
    eventDate: "Date de l'événement",
    location: 'Lieu',
    author: 'Auteur',
    group: 'Groupe',
    attachments: 'Pièces jointes',
  },
  en: {
    type: 'Type',
    date: 'Date',
    eventDate: 'Event date',
    location: 'Location',
    author: 'Author',
    group: 'Group',
    attachments: 'Attachments',
  },
  es: {
    type: 'Tipo',
    date: 'Fecha',
    eventDate: 'Fecha del evento',
    location: 'Lugar',
    author: 'Autor',
    group: 'Grupo',
    attachments: 'Archivos adjuntos',
  },
};

const LOCALE_MAP = { fr: 'fr-CH', en: 'en-GB', es: 'es-ES' };

function formatDate(isoDate, fallback, lang) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return fallback || '';
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return fallback || isoDate;
  return new Intl.DateTimeFormat(LOCALE_MAP[lang], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

/**
 * Strip HTML tags to plain text for language detection or summary fallback.
 */
function stripHtml(html) {
  return String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Heuristic detector: returns 'fr' or 'en' ONLY when text is overwhelmingly in that single language;
 * returns 'mixed' otherwise so bilingual or ambiguous texts get cleanly localized.
 */
function detectDominantLang(text) {
  const plain = stripHtml(text).toLowerCase();
  const words = plain.match(/[a-zàâäçéèêëîïôöùûüœæ'-]{2,}/g) || [];
  if (words.length < 8) return 'mixed';

  const frWords = new Set([
    'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'en', 'pour', 'dans', 'par',
    'sur', 'avec', 'est', 'sont', 'qui', 'que', 'au', 'aux', 'ce', 'cette', 'ces', 'nous',
    'vous', 'ils', 'elles', 'mais', 'ou', 'donc', 'plus', 'tout', 'tous', 'toutes', 'être',
    'avoir', 'faire', 'comme', 'leur', 'leurs', 'entre', 'vers', 'aussi', 'très', 'sans',
    'projet', 'projets', 'ville', 'villes', 'urbanisme', 'communs', 'atelier', 'territoire',
  ]);
  const enWords = new Set([
    'the', 'of', 'and', 'to', 'in', 'for', 'is', 'are', 'that', 'with', 'on', 'as', 'by',
    'this', 'from', 'be', 'or', 'an', 'at', 'which', 'we', 'you', 'they', 'their', 'our',
    'can', 'will', 'all', 'has', 'have', 'not', 'but', 'about', 'more', 'through', 'between',
    'project', 'projects', 'city', 'cities', 'urban', 'workshop', 'research', 'public', 'tools',
  ]);

  let fr = 0;
  let en = 0;
  let frAccented = 0;
  for (const w of words) {
    if (frWords.has(w)) fr += 1;
    if (enWords.has(w)) en += 1;
    if (/[àâçéèêëîïôùûœ]/.test(w)) frAccented += 1;
  }
  const totalHits = fr + en;
  if (totalHits < 4) return 'mixed';
  const frRatio = (fr + frAccented * 0.4) / (totalHits + frAccented * 0.4);
  const enRatio = en / (totalHits + frAccented * 0.4);
  if (frRatio >= 0.85 && en <= 4) return 'fr';
  if (enRatio >= 0.85 && fr <= 4) return 'en';
  return 'mixed';
}

/**
 * Protect <img> and <iframe> tags before sending HTML to the LLM so image paths and embeds
 * can NEVER be modified or lost.
 */
function protectMediaTags(html) {
  const media = [];
  let out = String(html || '');
  out = out.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, (m) => {
    const token = `[[MEDIA_${media.length}]]`;
    media.push(m);
    return token;
  });
  out = out.replace(/<img\b[^>]*\/?>/gi, (m) => {
    const token = `[[MEDIA_${media.length}]]`;
    media.push(m);
    return token;
  });
  return { protectedHtml: out, media };
}

function restoreMediaTags(html, media) {
  let out = String(html || '');
  const missing = [];
  for (let i = 0; i < media.length; i += 1) {
    const token = `[[MEDIA_${i}]]`;
    if (out.includes(token)) {
      out = out.split(token).join(media[i]);
    } else {
      missing.push(i);
    }
  }
  return { restoredHtml: out, missing };
}

function sanitizeHtml(html) {
  return String(html || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
}

/**
 * Split long HTML into chunks <= maxChars at block closing tag boundaries.
 */
function splitHtmlBlocks(html, maxChars = 6500) {
  if (html.length <= maxChars) return [html];
  const parts = html.split(/(?<=<\/(?:p|ul|ol|blockquote|h[1-6]|figure|pre)>|<hr\s*\/?>)/i);
  const chunks = [];
  let cur = '';
  for (const part of parts) {
    if (cur.length + part.length > maxChars && cur.trim()) {
      chunks.push(cur);
      cur = part;
    } else {
      cur += part;
    }
  }
  if (cur.trim()) chunks.push(cur);
  return chunks.length ? chunks : [html];
}

/**
 * Deterministic HTML -> Markdown converter for localized Copy/Download Markdown.
 */
function htmlToMarkdown(html) {
  let s = String(html || '');
  s = s.replace(/\r\n/g, '\n');
  // Images
  s = s.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = (/src="([^"]*)"/i.exec(tag) || [])[1] || '';
    const alt = (/alt="([^"]*)"/i.exec(tag) || [])[1] || '';
    return src ? `\n\n![${alt}](${src})\n\n` : '';
  });
  // Iframes -> keep direct URL as link
  s = s.replace(/<iframe\b[^>]*src="([^"]*)"[^>]*>[\s\S]*?<\/iframe>/gi, (_, src) => `\n\n${src}\n\n`);
  // Links
  s = s.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => {
    const label = stripHtml(inner) || href;
    return `[${label}](${href})`;
  });
  // Headings
  s = s.replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, (_, t) => `\n\n# ${stripHtml(t)}\n\n`);
  s = s.replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, (_, t) => `\n\n## ${stripHtml(t)}\n\n`);
  s = s.replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, (_, t) => `\n\n### ${stripHtml(t)}\n\n`);
  s = s.replace(/<h4\b[^>]*>([\s\S]*?)<\/h4>/gi, (_, t) => `\n\n#### ${stripHtml(t)}\n\n`);
  // Bold & italic
  s = s.replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, '**$1**');
  s = s.replace(/<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, '*$1*');
  // List items
  s = s.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${stripHtml(inner)}`);
  s = s.replace(/<\/?(?:ul|ol)\b[^>]*>/gi, '\n');
  // Blockquotes
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const lines = stripHtml(inner).split('\n').map((l) => `> ${l.trim()}`).join('\n');
    return `\n\n${lines}\n\n`;
  });
  // Line breaks & paragraphs & hr
  s = s.replace(/<hr\s*\/?>/gi, '\n\n---\n\n');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/p>/gi, '\n\n');
  s = s.replace(/<[^>]+>/g, '');
  // Entities
  s = s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s;
}

function buildLocalizedMarkdown(item, loc, lang, localizedGroupName) {
  const L = MD_LABELS[lang];
  const lines = [`# ${loc.title}`, ''];
  const typeLabel = item.typeLabel?.[lang] || item.typeLabel?.fr || '';
  if (typeLabel) lines.push(`**${L.type} :** ${typeLabel}`);
  const formattedDate = formatDate(item.date, item.dateDisplay, lang);
  if (formattedDate) lines.push(`**${L.date} :** ${formattedDate}`);
  if (loc.eventDate) lines.push(`**${L.eventDate} :** ${loc.eventDate}`);
  if (loc.location) lines.push(`**${L.location} :** ${loc.location}`);
  if (item.author) lines.push(`**${L.author} :** ${item.author}`);
  if (localizedGroupName) lines.push(`**${L.group} :** ${localizedGroupName}`);
  lines.push('');

  const bodyMd = htmlToMarkdown(loc.bodyHtml);
  if (bodyMd) {
    lines.push(bodyMd);
    lines.push('');
  }

  if (item.attachments && item.attachments.length > 0) {
    lines.push(`## ${L.attachments}`);
    lines.push('');
    for (const att of item.attachments) {
      const title = loc.attachments?.[att.url] || att.title;
      lines.push(`- [${title}](${att.url})`);
    }
    lines.push('');
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

function isFilenameTitle(title) {
  return /\.(pdf|docx?|xlsx?|pptx?|csv|zip|rar|7z|mp4|mp3|wav|png|jpe?g|webp|svg|txt|odt|ods|odp)$/i.test(
    String(title || '').trim(),
  );
}

async function callAI({ system, user, schema, maxTokens = 8192, label = '' }) {
  for (let attempt = 1; attempt <= 7; attempt += 1) {
    try {
      const body = {
        model: MODEL,
        temperature: 0.1,
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      };
      if (schema) {
        body.response_format = {
          type: 'json_schema',
          json_schema: { name: 'translation_result', strict: true, schema },
        };
      }
      const res = await fetch(API_URL, {
        method: 'POST',
        signal: AbortSignal.timeout(90000),
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
      if (res.status === 429) {
        const ra = Math.min(60, Math.max(4, Number(res.headers.get('retry-after')) || 12));
        console.log(`  [429] ${label} waiting ${ra}s...`);
        await sleep(ra * 1000);
        continue;
      }
      if (res.status >= 500) {
        console.log(`  [${res.status}] ${label} retry ${attempt}...`);
        await sleep(2500 * attempt);
        continue;
      }
      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Empty response (${res.status}): ${JSON.stringify(data).slice(0, 200)}`);
      }
      return content;
    } catch (err) {
      if (attempt === 7) throw err;
      console.log(`  [retry ${attempt}] ${label}: ${err.message}`);
      await sleep(2000 * attempt);
    }
  }
  throw new Error(`Exhausted retries for ${label}`);
}

const DOMAIN_GLOSSARY = [
  'Domain context: Open Urbanism Foundation (Fondation Urbanisme Ouvert, Geneva, Switzerland), open-source participatory urbanism, Unlimited Cities civic-tech platform, Multigination (DUT Horizon Europe research project), urban commons (communs urbains), contributory economy (économie contributive), Living Labs, Innosuisse Innovation Booster.',
  'Proper nouns to preserve as-is (do NOT invent translations): Open Urbanism Foundation (EN) / Fondation Urbanisme Ouvert (FR) / Fundación Urbanismo Abierto (ES), Unlimited Cities, Multigination, Alain Renk, Hugues Aubin, Estelle Sanchez-Pointet, Michel Léonard, ZHAW, HES-SO, ENoLL, UN-Habitat, Innosuisse, CitSciHelvetia, Winterthur, Grüze, Vernier, Rigot, Parc Libellule, GE2050, OLLD_26, Kalix®, Goodwall, Fabrique des Mobilités, Festijovial.',
  'Translate city/country names naturally for the target language (e.g. Genève -> Geneva / Ginebra; Suisse -> Switzerland / Suiza; keep Winterthur as Winterthur in EN/FR/ES).',
  'When a title or attachment label specifies the language of a downloadable file (e.g. "Article en Français", "Article en Espagnol"), NEVER change which language the file is in: e.g. in ES, "Article en Français" -> "Artículo en francés" and "Article en Espagnol" -> "Artículo en español".',
  'Translate dates naturally into the target language (e.g. "3 septembre 2026 - 10 septembre 2026" -> EN "3 September 2026 - 10 September 2026", ES "3 de septiembre de 2026 - 10 de septiembre de 2026").',
  'If a field is empty (""), keep it empty ("").',
  'Never invent facts or omit meaning. Keep tone natural, clear, editorial, and accurate.',
].join('\n');

async function translateMetadata(fields, label) {
  const schema = {
    type: 'object',
    properties: {
      en: {
        type: 'object',
        properties: Object.fromEntries(Object.keys(fields).map((k) => [k, { type: 'string' }])),
        required: Object.keys(fields),
        additionalProperties: false,
      },
      fr: {
        type: 'object',
        properties: Object.fromEntries(Object.keys(fields).map((k) => [k, { type: 'string' }])),
        required: Object.keys(fields),
        additionalProperties: false,
      },
      es: {
        type: 'object',
        properties: Object.fromEntries(Object.keys(fields).map((k) => [k, { type: 'string' }])),
        required: Object.keys(fields),
        additionalProperties: false,
      },
    },
    required: ['en', 'fr', 'es'],
    additionalProperties: false,
  };

  const system = [
    'You are a professional editorial translator for the Open Urbanism Foundation Hub.',
    'Given a JSON object of metadata strings (which may be in French, English, or mixed), return complete, idiomatic translations in English (en), French (fr), and Spanish (es).',
    'If a field is already naturally written in one of the target languages, keep it faithful (fixing only foreign-language fragments like "Located at:" in FR/ES or French month names in EN/ES).',
    DOMAIN_GLOSSARY,
  ].join('\n');

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    try {
      const raw = await callAI({
        system,
        user: `Translate all fields into en, fr, and es:\n${JSON.stringify(fields)}`,
        schema,
        maxTokens: 3072,
        label,
      });
      return JSON.parse(raw);
    } catch (err) {
      if (attempt === 4) throw err;
      console.log(`  [meta-json retry ${attempt}] ${label}: ${err.message}`);
      await sleep(1500 * attempt);
    }
  }
  throw new Error(`Metadata parse failed for ${label}`);
}

function stripCodeFences(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:html)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
  return s;
}

const LANG_FULL = { en: 'English', fr: 'French', es: 'Spanish' };

async function translateHtmlFragment(html, targetLang, label) {
  if (!html || !html.trim()) return '';
  const { protectedHtml, media } = protectMediaTags(html);
  const chunks = splitHtmlBlocks(protectedHtml, 5500);
  const translatedChunks = [];

  for (let c = 0; c < chunks.length; c += 1) {
    const chunk = chunks[c];
    // If chunk contains only media tokens / whitespace, no need to call AI
    const textWithoutMedia = stripHtml(chunk.replace(/\[\[MEDIA_\d+\]\]/g, ''));
    if (!textWithoutMedia) {
      translatedChunks.push(chunk);
      continue;
    }

    const expectedTokens = [...chunk.matchAll(/\[\[MEDIA_\d+\]\]/g)].map((m) => m[0]);
    const hasMedia = expectedTokens.length > 0;
    const systemLines = [
      `You are a professional editorial translator for the Open Urbanism Foundation Hub. Translate the provided HTML content into natural, idiomatic ${LANG_FULL[targetLang]}.`,
      'CRITICAL HTML RULES:',
      '- Return ONLY the translated HTML. No commentary, no explanation, no markdown code fences.',
      '- Preserve the EXACT HTML structure and EVERY opening/closing tag (including the first heading tag like <h1>, <h2>, <p>, <ul>, <ol>, <li>, <blockquote>, <strong>, <em>, <b>, <i>, <u>, <br/>, <hr/>, <a>, <figure>, <figcaption>, <pre>, <sup>, <sub>). Never strip tags from headings or paragraphs.',
      '- Preserve EVERY href, target, rel attribute on <a> tags verbatim; translate ONLY the visible link text (unless the visible text itself is a bare URL).',
    ];
    if (hasMedia) {
      systemLines.push(
        `- This HTML contains exact placeholder tokens (${expectedTokens.join(', ')}). Keep ONLY those exact tokens verbatim in their original position. NEVER invent new placeholders.`,
      );
    }
    systemLines.push(
      '- NEVER add <script>, <style>, or inline event attributes.',
      DOMAIN_GLOSSARY,
    );
    const system = systemLines.join('\n');

    const estimatedTokens = Math.min(8192, Math.max(1024, Math.ceil(chunk.length * 0.9)));
    let translated = '';
    for (let tryCount = 1; tryCount <= 3; tryCount += 1) {
      const userPrompt = hasMedia
        ? `Translate this HTML into ${LANG_FULL[targetLang]} while preserving all tags, URLs, and the existing placeholders (${expectedTokens.join(', ')}):\n\n${chunk}`
        : `Translate this HTML into ${LANG_FULL[targetLang]} while preserving all HTML tags and URLs:\n\n${chunk}`;
      const raw = await callAI({
        system,
        user: userPrompt,
        maxTokens: estimatedTokens,
        label: `${label}:${targetLang}:chunk${c + 1}/${chunks.length}`,
      });
      translated = sanitizeHtml(stripCodeFences(raw));
      const allExpectedPresent = expectedTokens.every((tok) => translated.includes(tok));
      const foundTokens = [...translated.matchAll(/\[\[MEDIA_\d+\]\]/g)].map((m) => m[0]);
      const noSpuriousTokens = foundTokens.every((tok) => expectedTokens.includes(tok));
      if (translated && allExpectedPresent && noSpuriousTokens) break;
      console.log(`  [media-token retry ${tryCount}] ${label}:${targetLang}:chunk${c + 1}`);
    }
    // Safety net: remove any spurious placeholders and ensure expected ones exist
    translated = translated.replace(/\[\[MEDIA_\d+\]\]/g, (tok) =>
      expectedTokens.includes(tok) ? tok : '',
    );
    for (const tok of expectedTokens) {
      if (!translated.includes(tok)) {
        translated += `\n<p>${tok}</p>`;
      }
    }
    translatedChunks.push(translated);
  }

  const joined = translatedChunks.join('\n');
  const { restoredHtml } = restoreMediaTags(joined, media);
  return sanitizeHtml(restoredHtml);
}

async function runPool(items, concurrency, worker) {
  let idx = 0;
  async function next() {
    while (idx < items.length) {
      const i = idx;
      idx += 1;
      await worker(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => next()));
}

async function translateGroup(group) {
  if (
    !FORCE &&
    group.translations?.en?.name &&
    group.translations?.fr?.name &&
    group.translations?.es?.name &&
    group.translations?.en?.descriptionHtml !== undefined &&
    group.translations?.fr?.descriptionHtml !== undefined &&
    group.translations?.es?.descriptionHtml !== undefined
  ) {
    console.log(`[group ${group.id}] cached`);
    return;
  }

  console.log(`[group ${group.id}] translating "${group.name}"...`);
  const meta = await translateMetadata(
    {
      name: group.name || '',
      description: group.description || '',
      location: group.location || '',
    },
    `group-${group.id}-meta`,
  );

  const domLang = detectDominantLang(group.descriptionHtml);
  const htmlByLang = {};
  for (const lang of LANGS) {
    if (!group.descriptionHtml?.trim()) {
      htmlByLang[lang] = '';
    } else if (domLang === lang) {
      htmlByLang[lang] = group.descriptionHtml;
    } else {
      htmlByLang[lang] = await translateHtmlFragment(
        group.descriptionHtml,
        lang,
        `group-${group.id}-html`,
      );
    }
  }

  group.translations = {
    en: {
      name: meta.en.name,
      description: meta.en.description,
      descriptionHtml: htmlByLang.en,
      location: meta.en.location,
    },
    fr: {
      name: meta.fr.name,
      description: meta.fr.description,
      descriptionHtml: htmlByLang.fr,
      location: meta.fr.location,
    },
    es: {
      name: meta.es.name,
      description: meta.es.description,
      descriptionHtml: htmlByLang.es,
      location: meta.es.location,
    },
  };
}

function getTypeLabel(item) {
  const map = item.kind === 'event' ? TAXONOMIES.eventTypes : TAXONOMIES.topicTypes;
  return map[item.typeId] || item.typeLabel;
}

async function translateItem(indexItem, groupById) {
  const detPath = join(ITEMS_DIR, `${indexItem.id}.json`);
  if (!existsSync(detPath)) {
    throw new Error(`Missing detail file: ${detPath}`);
  }
  const detail = JSON.parse(readFileSync(detPath, 'utf8'));

  // Always refresh typeLabel with curated taxonomies
  const curatedType = getTypeLabel(indexItem);
  indexItem.typeLabel = curatedType;
  detail.typeLabel = curatedType;

  const alreadyDone =
    !FORCE &&
    detail.translations?.en?.title &&
    detail.translations?.fr?.title &&
    detail.translations?.es?.title &&
    typeof detail.translations?.en?.bodyHtml === 'string' &&
    typeof detail.translations?.fr?.bodyHtml === 'string' &&
    typeof detail.translations?.es?.bodyHtml === 'string' &&
    typeof detail.translations?.en?.markdown === 'string';

  if (alreadyDone) {
    // Sync indexItem translations from detail file
    indexItem.translations = {};
    for (const lang of LANGS) {
      const tr = detail.translations[lang];
      indexItem.translations[lang] = {
        title: tr.title,
        summary: tr.summary,
        ...(tr.eventDate ? { eventDate: tr.eventDate } : {}),
        ...(tr.location ? { location: tr.location } : {}),
      };
    }
    console.log(`[item ${indexItem.id}] cached`);
    return;
  }

  console.log(`[item ${indexItem.id}] (${indexItem.kind}/${indexItem.lang}) translating "${indexItem.title.slice(0, 60)}"...`);

  // Prepare metadata fields (including non-filename attachment titles)
  const fields = {
    title: detail.title || indexItem.title || '',
    summary: detail.summary || indexItem.summary || '',
    eventDate: detail.eventDate || '',
    location: detail.location || '',
  };
  const translatableAtts = [];
  for (let i = 0; i < (detail.attachments || []).length; i += 1) {
    const att = detail.attachments[i];
    if (att.title && !isFilenameTitle(att.title)) {
      const key = `att_${i}`;
      fields[key] = att.title;
      translatableAtts.push({ key, url: att.url });
    }
  }

  const meta = await translateMetadata(fields, `item-${indexItem.id}-meta`);

  const domLang = detectDominantLang(detail.bodyHtml);
  const bodyByLang = {};
  for (const lang of LANGS) {
    if (!detail.bodyHtml?.trim()) {
      bodyByLang[lang] = '';
    } else if (domLang === lang) {
      bodyByLang[lang] = detail.bodyHtml;
    } else {
      bodyByLang[lang] = await translateHtmlFragment(
        detail.bodyHtml,
        lang,
        `item-${indexItem.id}-body`,
      );
    }
  }

  const translations = {};
  for (const lang of LANGS) {
    const attMap = {};
    for (const { key, url } of translatableAtts) {
      if (meta[lang][key]) attMap[url] = meta[lang][key];
    }
    const locObj = {
      title: meta[lang].title || detail.title,
      summary: meta[lang].summary || detail.summary,
      ...(meta[lang].eventDate ? { eventDate: meta[lang].eventDate } : {}),
      ...(meta[lang].location ? { location: meta[lang].location } : {}),
      bodyHtml: bodyByLang[lang],
      ...(Object.keys(attMap).length > 0 ? { attachments: attMap } : {}),
    };
    const grp = detail.group ? groupById.get(detail.group.id) : null;
    const grpName = grp?.translations?.[lang]?.name || detail.group?.name || '';
    locObj.markdown = buildLocalizedMarkdown(detail, locObj, lang, grpName);
    translations[lang] = locObj;
  }

  detail.translations = translations;
  writeFileSync(detPath, JSON.stringify(detail, null, 2) + '\n', 'utf8');

  indexItem.translations = {};
  for (const lang of LANGS) {
    const tr = translations[lang];
    indexItem.translations[lang] = {
      title: tr.title,
      summary: tr.summary,
      ...(tr.eventDate ? { eventDate: tr.eventDate } : {}),
      ...(tr.location ? { location: tr.location } : {}),
    };
  }
}

async function main() {
  const indexData = JSON.parse(readFileSync(INDEX_PATH, 'utf8'));

  // 1. Update taxonomies deterministically
  indexData.taxonomies = TAXONOMIES;

  // 2. Translate groups
  const groupsToRun = ONLY_GROUPS
    ? indexData.groups.filter((g) => ONLY_GROUPS.has(String(g.id)))
    : ONLY_IDS
      ? []
      : indexData.groups;
  if (groupsToRun.length > 0) {
    console.log(`Translating ${groupsToRun.length} groups...`);
    await runPool(groupsToRun, CONCURRENCY, translateGroup);
    // Persist index after groups
    writeFileSync(INDEX_PATH, JSON.stringify(indexData, null, 2) + '\n', 'utf8');
  }

  const groupById = new Map(indexData.groups.map((g) => [g.id, g]));

  // 3. Translate resources + events
  const allItems = [...indexData.resources, ...indexData.events];
  const targetItems = ONLY_IDS
    ? allItems.filter((it) => ONLY_IDS.has(String(it.id)))
    : allItems;

  console.log(`Translating ${targetItems.length} hub items (concurrency=${CONCURRENCY})...`);
  let done = 0;
  await runPool(targetItems, CONCURRENCY, async (item) => {
    await translateItem(item, groupById);
    done += 1;
    if (done % 10 === 0 || done === targetItems.length) {
      writeFileSync(INDEX_PATH, JSON.stringify(indexData, null, 2) + '\n', 'utf8');
      console.log(`  Progress: ${done}/${targetItems.length} saved`);
    }
  });

  // Final save
  writeFileSync(INDEX_PATH, JSON.stringify(indexData, null, 2) + '\n', 'utf8');
  console.log('Done!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
