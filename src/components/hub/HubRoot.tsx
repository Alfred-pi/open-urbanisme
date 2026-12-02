import { useEffect } from 'react';
import rawHubData from '../../data/hub-index.json';
import type { AppRoute } from '../../lib/router';
import type { HubIndexData } from '../../types/hub';
import { HubDetailPage } from './HubDetailPage';
import { HubGroupDetailPage } from './HubGroupDetailPage';
import { HubListPage } from './HubListPage';

const hubData = rawHubData as HubIndexData;
const KEY_RESOURCES = 'ouf_hub_last_resources';
const KEY_EVENTS = 'ouf_hub_last_events';

function readStoredHash(key: string, fallback: string): string {
  try {
    return window.sessionStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
}

function writeStoredHash(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // ignore storage errors in private contexts
  }
}

interface HubRootProps {
  route: Exclude<AppRoute, { view: 'home' }>;
}

export default function HubRoot({ route }: HubRootProps) {
  useEffect(() => {
    if (route.view === 'hub-resources') {
      writeStoredHash(KEY_RESOURCES, route.query ? `#/hub?${route.query}` : '#/hub');
    } else if (route.view === 'hub-events') {
      writeStoredHash(KEY_EVENTS, route.query ? `#/hub/events?${route.query}` : '#/hub/events');
    }
  }, [route]);

  switch (route.view) {
    case 'hub-resources':
      return <HubListPage data={hubData} activeTab="resources" queryString={route.query} />;
    case 'hub-events':
      return <HubListPage data={hubData} activeTab="events" queryString={route.query} />;
    case 'hub-groups':
      return <HubListPage data={hubData} activeTab="groups" queryString={route.query} />;
    case 'hub-resource-detail':
      return (
        <HubDetailPage
          key={`res:${route.slug}`}
          data={hubData}
          kind="resource"
          slug={route.slug}
          backHash={readStoredHash(KEY_RESOURCES, '#/hub')}
        />
      );
    case 'hub-event-detail':
      return (
        <HubDetailPage
          key={`ev:${route.slug}`}
          data={hubData}
          kind="event"
          slug={route.slug}
          backHash={readStoredHash(KEY_EVENTS, '#/hub/events')}
        />
      );
    case 'hub-group-detail':
      return <HubGroupDetailPage key={`grp:${route.slug}`} data={hubData} slug={route.slug} />;
  }
}
