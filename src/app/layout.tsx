import './globals.css';
import type { Metadata } from 'next';
import { ClerkProvider } from '@clerk/nextjs';
import { ThemeProvider } from '@/components/ThemeProvider';
import { Toaster } from 'sonner';
import { ConfirmProvider } from '@/components/ui/ConfirmProvider';
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import { cn } from "@/lib/utils";

const fontSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--skulbase-sans",
  display: "swap",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--skulbase-mono",
});

export const metadata: Metadata = {
  title: 'Skulbase — Modern School Management System',
  description: 'Manage report cards, students, teachers, classes, exams, attendance, parents, and academic analytics from one powerful platform.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // signInUrl/signUpUrl keep every Clerk-initiated redirect (OAuth transfer,
    // expired session, etc.) on our own pages instead of falling back to
    // Clerk's hosted Account Portal — which is what makes a returning user land
    // on a stray/"clerk" account instead of the real one they signed in with.
    <ClerkProvider afterSignOutUrl="/login" signInUrl="/login" signUpUrl="/signup">
      <html lang="en" data-theme="light" className={cn("font-sans", fontSans.variable, fontMono.variable)}>
        <body className={`overflow-x-hidden antialiased bg-background text-foreground`}>
          <div id="clerk-captcha" />
          <ThemeProvider><ConfirmProvider>{children}</ConfirmProvider></ThemeProvider>
          <Toaster richColors position="top-right" />
        </body>
      </html>
    </ClerkProvider>
  );
}
