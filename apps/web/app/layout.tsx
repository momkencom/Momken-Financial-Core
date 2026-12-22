import type { Metadata } from 'next';
import './globals.css';
import { ApexLayout } from '@/components/apex/ApexLayout';

export const metadata: Metadata = {
  title: 'Momken Financial Core — Admin Console',
  description: 'Enterprise multi-company financial core and double-entry accounting ledger with Oracle APEX inspired UX, interactive grid editing, maker-checker controls, and cryptographic audit hash-chain.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <body className="antialiased min-h-screen">
        <ApexLayout>{children}</ApexLayout>
      </body>
    </html>
  );
}
