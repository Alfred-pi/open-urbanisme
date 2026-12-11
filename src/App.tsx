import { lazy, Suspense, useEffect, useState } from 'react';
import { LanguageProvider, useLanguage } from './i18n/LanguageContext';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { Hero } from './sections/Hero';
import { About } from './sections/About';
import { Approaches } from './sections/Approaches';
import { Trust } from './sections/Trust';
import { Innovation } from './sections/Innovation';
import { Deployment } from './sections/Deployment';
import { Universities } from './sections/Universities';
import { Network } from './sections/Network';
import { isHubRoute, parseRoute } from './lib/router';
import type { AppRoute } from './lib/router';

const HubRoot = lazy(() => import('./components/hub/HubRoot'));

function HubFallback() {
  return (
    <div className="hub-page">
      <div className="hub-wrap" style={{ paddingTop: '3rem', paddingBottom: '4rem' }}>
        <div className="hub-skeleton" aria-busy="true">
          <div className="hub-skeleton__line w-1/3" />
          <div className="hub-skeleton__line w-2/3" />
          <div className="hub-skeleton__line w-full" />
        </div>
      </div>
    </div>
  );
}

function AppContent() {
  const { t } = useLanguage();
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (route.view === 'home') {
      document.title = t.meta.homeTitle;
      if (route.anchor) {
        const anchorId = route.anchor;
        requestAnimationFrame(() => {
          const el = document.getElementById(anchorId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth' });
          }
        });
      } else {
        window.scrollTo({ top: 0 });
      }
    } else {
      document.title = t.meta.hubTitle;
    }
  }, [route, t.meta.homeTitle, t.meta.hubTitle]);

  const hubActive = isHubRoute(route);

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <Navbar isHubActive={hubActive} />
      <main>
        {route.view === 'home' ? (
          <>
            <Hero />
            <About />
            <Approaches />
            <Trust />
            <Innovation />
            <Deployment />
            <Universities />
            <Network />
          </>
        ) : (
          <Suspense fallback={<HubFallback />}>
            <HubRoot route={route} />
          </Suspense>
        )}
      </main>
      <Footer />
    </div>
  );
}

function App() {
  return (
    <LanguageProvider>
      <AppContent />
    </LanguageProvider>
  );
}

export default App;
