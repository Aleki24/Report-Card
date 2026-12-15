import React from 'react';

export default function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-xl font-bold tracking-tight text-foreground">
      {children}
    </h2>
  );
}
