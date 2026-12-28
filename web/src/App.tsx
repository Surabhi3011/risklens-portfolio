import { lazy, Suspense, useEffect, useState } from 'react';
import CommercialApp from './CommercialApp';

const ResidentialApp = lazy(() => import('./ResidentialApp'));

type View = 'commercial' | 'residential';
const viewFromUrl = (): View => (new URLSearchParams(window.location.search).get('view') === 'residential' ? 'residential' : 'commercial');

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
    window.history.pushState(null, '', next === 'residential' ? '?view=residential' : window.location.pathname);
    setView(next);
    window.scrollTo(0, 0);
  };

  return view === 'residential' ? (
    <Suspense fallback={null}>
      <ResidentialApp
        onSwitchView={() => {
          switchTo('commercial');
        }}
      />
    </Suspense>
  ) : (
    <CommercialApp
      onSwitchView={() => {
        switchTo('residential');
      }}
    />
  );
}
