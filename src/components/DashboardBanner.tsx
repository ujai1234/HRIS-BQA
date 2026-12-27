import type { ReactNode } from 'react';

export function DashboardBanner({ role, title, children }: {
  role: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="bqa-banner relative isolate overflow-hidden">
      <div className="banner-copy">
        <h1 className="font-display font-semibold wrap-anywhere">{title}</h1>
        <div className="mt-2 text-sm leading-relaxed">{children}</div>
      </div>
      <div className="banner-campus">
        <img src="/campus.svg" alt="" />
        <span>{role}</span>
      </div>
    </div>
  );
}
