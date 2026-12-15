import type { ReactNode } from 'react';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';

type MarketingShellProps = {
  children: ReactNode;
  /** Extra page-level layers drawn behind the navbar, e.g. the landing page's WebGL aurora. */
  backdrop?: ReactNode;
};

/** The frame every public marketing page shares: ambient glow, navbar, content, footer. */
export function MarketingShell({ children, backdrop }: MarketingShellProps) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-card [font-family:Inter,system-ui,sans-serif] [--font-body:Inter,system-ui,sans-serif] [--font-sans:Inter,system-ui,sans-serif] [--font-display:Inter,system-ui,sans-serif] [--font-heading:Inter,system-ui,sans-serif] transition-colors duration-500">
      {backdrop}

      <Navbar />
      <main className="relative z-10">{children}</main>
      <Footer />
    </div>
  );
}
