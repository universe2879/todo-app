import type { Metadata } from 'next';
import Nav from '@/components/Nav';
import './globals.css';

export const metadata: Metadata = {
  title: '할 일 관리',
  description: '할 일 → 주간 계획 → 1년 목표를 연결하는 개인용 할 일 관리 앱',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">
        <div className="md:flex">
          <Nav />
          <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-4 py-6 md:px-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
