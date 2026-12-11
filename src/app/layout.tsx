import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-body',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  title: 'HR Nexus AI — HR Dashboard',
  description: 'AI-assisted employee feedback for employers',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={`${jakarta.variable} antialiased`}
        style={{ ['--font-display' as string]: 'var(--font-body)' }}
      >
        {children}
      </body>
    </html>
  );
}
