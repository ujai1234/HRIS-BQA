import { useEffect, useRef } from 'react';

// A chart below the fold should start when the user reaches it.
export function useChartReveal<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const chart = ref.current;
    if (!chart || !enabled || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      chart.dataset.revealed = 'true';
      observer.disconnect();
    }, { threshold: 0.15 });
    observer.observe(chart);
    return () => {
      observer.disconnect();
      delete chart.dataset.revealed;
    };
  }, [enabled]);
  return ref;
}
