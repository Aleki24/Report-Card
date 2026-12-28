import type { ReactNode } from 'react';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';

type MarketingShellProps = {
  children: ReactNode;
  /** Extra page-level layers drawn behind the navbar, e.g. the landing page's WebGL aurora. */
  header?: ReactNode;
  footer?: ReactNode;
  backdrop?: ReactNode;
};

/** The frame every public marketing page shares: ambient glow, navbar, content, footer. */
export function MarketingShell({ children, backdrop, header = <Navbar />, footer = <Footer /> }: MarketingShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-card font-sans transition-colors duration-500">
      {backdrop}

      {header}
      <main className="relative z-10">{children}</main>
      {footer}
    </div>
  );
}
