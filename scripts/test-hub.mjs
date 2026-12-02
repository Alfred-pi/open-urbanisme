import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  buildSearchableDocs,
  countActiveFilters,
  normalizeText,
  runHubFilter,
  tokenizeQuery,
} from '../src/lib/hubFilter.ts';
import {
  buildHubListHash,
  createEmptyFilterState,
  parseHubQuery,
  parseRoute,
  serializeHubQuery,
} from '../src/lib/router.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const indexData = JSON.parse(readFileSync(path.join(ROOT, 'src/data/hub-index.json'), 'utf8'));

test('router parses landing anchors, hub tabs, queries, and detail routes', () => {
  assert.deepEqual(parseRoute(''), { view: 'home' });
  assert.deepEqual(parseRoute('#/'), { view: 'home' });
  assert.deepEqual(parseRoute('#about'), { view: 'home', anchor: 'about' });
  assert.deepEqual(parseRoute('#/hub'), { view: 'hub-resources', query: '' });
  assert.deepEqual(parseRoute('#/hub?q=winterthur&type=3'), {
    view: 'hub-resources',
    query: 'q=winterthur&type=3',
  });
  assert.deepEqual(parseRoute('#/hub/events?year=2026'), {
    view: 'hub-events',
    query: 'year=2026',
  });
  assert.deepEqual(parseRoute('#/hub/groups?q=multigination'), {
    view: 'hub-groups',
    query: 'q=multigination',
  });
  assert.deepEqual(parseRoute('#/hub/resources/187-olld-26'), {
    view: 'hub-resource-detail',
    slug: '187-olld-26',
  });
  assert.deepEqual(parseRoute('#/hub/events/180-multigination'), {
    view: 'hub-event-detail',
    slug: '180-multigination',
  });
  assert.deepEqual(parseRoute('#/hub/groups/17-multigination'), {
    view: 'hub-group-detail',
    slug: '17-multigination',
  });
});

test('router query serialization round-trips filters cleanly', () => {
  const st = {
    ...createEmptyFilterState(),
    q: 'mobilités',
    type: ['3', '1'],
    domain: ['230'],
    sort: 'title-asc',
  };
  const qs = serializeHubQuery(st);
  const parsed = parseHubQuery(qs);
  assert.deepEqual(parsed, st);
  assert.equal(buildHubListHash('resources', st), `#/hub?${qs}`);
  assert.equal(buildHubListHash('events', createEmptyFilterState()), '#/hub/events');
});

test('normalizeText handles diacritics, apostrophes, and ligatures', () => {
  assert.equal(normalizeText('Économie œuvre l’urbanisme'), "economie oeuvre l'urbanisme");
  assert.deepEqual(tokenizeQuery('  Mobilités  Genève '), ['mobilites', 'geneve']);
});

test('cross-faceted filtering computes accurate counts and sorting on real dataset', () => {
  const docs = buildSearchableDocs(indexData.resources);
  const activeGroups = ['type', 'domain', 'theme', 'group', 'year', 'lang'];

  const base = runHubFilter(docs, createEmptyFilterState(), activeGroups);
  assert.equal(base.filtered.length, indexData.resources.length);
  assert.ok(base.filtered.length >= 90);

  // Filter by type=1 (Article théorique) and check cross-facet count for other types remains non-zero
  const stateType = { ...createEmptyFilterState(), type: ['1'] };
  const resType = runHubFilter(docs, stateType, activeGroups);
  assert.equal(resType.filtered.length, base.counts.type['1']);
  assert.equal(resType.counts.type['3'], base.counts.type['3']);
  assert.equal(countActiveFilters(stateType, activeGroups), 1);

  // Search diacritic-insensitively
  const stateSearch = { ...createEmptyFilterState(), q: 'multigination' };
  const resSearch = runHubFilter(docs, stateSearch, activeGroups);
  assert.ok(resSearch.filtered.length > 0);
  for (const d of resSearch.filtered) {
    assert.ok(d.haystack.includes('multigination'));
  }

  // Sort title-asc
  const stateTitle = { ...createEmptyFilterState(), sort: 'title-asc' };
  const resTitle = runHubFilter(docs, stateTitle, activeGroups);
  assert.ok(resTitle.filtered[0].sortTitle <= resTitle.filtered[resTitle.filtered.length - 1].sortTitle);
});

test('extracted hub dataset has complete detail files, valid mirrored images, and sanitized HTML', () => {
  const allItems = [...indexData.resources, ...indexData.events];
  assert.equal(allItems.length, indexData.stats.resources + indexData.stats.events);

  for (const item of allItems) {
    const detPath = path.join(ROOT, 'public/hub-data/items', `${item.id}.json`);
    assert.ok(existsSync(detPath), `Missing detail file for node ${item.id}`);
    const det = JSON.parse(readFileSync(detPath, 'utf8'));
    assert.equal(det.id, item.id);
    assert.ok(typeof det.markdown === 'string' && det.markdown.includes(item.title));
    assert.ok(!/<script\b/i.test(det.bodyHtml), `Unsafe <script> found in node ${item.id}`);

    if (item.heroImage && item.heroImage.startsWith('hub-media/')) {
      const imgPath = path.join(ROOT, 'public', item.heroImage);
      assert.ok(existsSync(imgPath), `Missing hero image ${item.heroImage} for node ${item.id}`);
    }

    const inlineImgs = [...det.bodyHtml.matchAll(/src="(hub-media\/[^"]+)"/g)].map((m) => m[1]);
    for (const rel of inlineImgs) {
      const imgPath = path.join(ROOT, 'public', rel);
      assert.ok(existsSync(imgPath), `Missing inline image ${rel} for node ${item.id}`);
    }
  }

  for (const g of indexData.groups) {
    if (g.heroImage && g.heroImage.startsWith('hub-media/')) {
      const imgPath = path.join(ROOT, 'public', g.heroImage);
      assert.ok(existsSync(imgPath), `Missing group hero image ${g.heroImage} for group ${g.id}`);
    }
  }
});
