import type { ReactNode } from 'react';

export function DashboardBanner({ role, title, children }: {
  role: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="hris-page-heading">
      <p className="hris-eyebrow text-sm font-medium">{role}</p>
      <h1 className="mt-1 text-2xl font-semibold wrap-anywhere sm:text-3xl">{title}</h1>
      <div className="hris-muted mt-2 text-sm leading-relaxed">{children}</div>
    </div>
  );
}
