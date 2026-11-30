import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FestPilot AI — Growth & Execution Platform',
  description: 'Intelligent growth analytics and execution for CampusFest 2025 (RISA Labs Growth APM Assignment)',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
