import { lazy, Suspense, useEffect, useState } from 'react';
import CommercialApp from './CommercialApp';
import { ContactPage } from './components/ContactPage';

const ResidentialApp = lazy(() => import('./ResidentialApp'));

type View = 'commercial' | 'residential' | 'contact';
const viewFromUrl = (): View => {
  const v = new URLSearchParams(window.location.search).get('view');
  return v === 'residential' || v === 'contact' ? v : 'commercial';
};

export default function App() {
  const [view, setView] = useState<View>(viewFromUrl);

  useEffect(() => {
    const onPop = (): void => {
      setView(viewFromUrl());
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
    };
  }, []);

  // Switch in place rather than reload, so an uploaded portfolio isn't lost.
  const switchTo = (next: View): void => {
    window.history.pushState(null, '', next === 'commercial' ? window.location.pathname : `?view=${next}`);
    setView(next);
    window.scrollTo(0, 0);
  };

  const toContact = (): void => {
    switchTo('contact');
  };

  if (view === 'contact') {
    return (
      <ContactPage
        onBack={() => {
          switchTo('commercial');
        }}
      />
    );
  }
  return view === 'residential' ? (
    <Suspense fallback={null}>
      <ResidentialApp
        onContact={toContact}
        onSwitchView={() => {
          switchTo('commercial');
        }}
      />
    </Suspense>
  ) : (
    <CommercialApp
      onContact={toContact}
      onSwitchView={() => {
        switchTo('residential');
      }}
    />
  );
}
