import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function TableRegion({ label, children }: { label: string; children: ReactElement }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const left = element.scrollLeft > 1;
      const right = element.scrollWidth - element.clientWidth - element.scrollLeft > 1;
      setEdges(prev => prev.left === left && prev.right === right ? prev : { left, right });
    };
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    if (element.firstElementChild) resize.observe(element.firstElementChild);
    element.addEventListener('scroll', measure, { passive: true });
    return () => {
      resize.disconnect();
      element.removeEventListener('scroll', measure);
    };
  }, []);

  const scroll = (direction: number) => {
    const element = ref.current;
    if (element) element.scrollBy({ left: direction * element.clientWidth * 0.8 });
  };
  const wide = edges.left || edges.right;
  return <>
    {wide && <div className="table-tools print:hidden">
      <span>Geser untuk melihat kolom lain</span>
      <button type="button" aria-controls={id} aria-label="Kolom sebelumnya" disabled={!edges.left} onClick={() => scroll(-1)}>
        <ChevronLeft size={18} />
      </button>
      <button type="button" aria-controls={id} aria-label="Kolom berikutnya" disabled={!edges.right} onClick={() => scroll(1)}>
        <ChevronRight size={18} />
      </button>
    </div>}
    <div id={id} ref={ref} className="table-region overflow-x-auto" role="region" aria-label={label} tabIndex={wide ? 0 : undefined}>
      {children}
    </div>
  </>;
}
