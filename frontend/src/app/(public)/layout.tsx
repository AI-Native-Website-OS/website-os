import { zh as titles } from '@/i18n/parts/pageTitles';
import type { Metadata } from 'next';
import PublicLayout from './public-layout';

export const metadata: Metadata = {
  title: {
    default: titles.home,
    template: '%s',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <PublicLayout>{children}</PublicLayout>;
}
