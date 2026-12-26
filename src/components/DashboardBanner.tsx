import type { ReactNode } from 'react';

export function DashboardBanner({ role, title, children }: {
  role: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="bqa-banner relative isolate overflow-hidden rounded-2xl bg-linear-to-r from-[#063b35] to-[#17685b] px-5 py-6 text-white sm:px-7 sm:py-8">
      <img src="/campus.svg" alt="" className="pointer-events-none absolute right-0 bottom-0 -z-10 hidden max-h-full w-[42%] object-contain object-right-bottom md:block" />
      <div className="md:w-[60%]">
        <p className="flex items-center gap-2 text-xs font-bold tracking-widest text-amber-200 uppercase">
          <span className="h-0.5 w-6 bg-amber-300" />{role}
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold wrap-anywhere sm:text-3xl">{title}</h1>
        <div className="mt-2 text-sm leading-relaxed text-emerald-50">{children}</div>
      </div>
    </div>
  );
}
