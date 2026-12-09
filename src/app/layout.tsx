import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import type { Metadata, Viewport } from 'next';
import './globals.css';

const SITE = 'https://tools.berrylabs.online';
const TITLE = '双币赢年化对比';
const DESCRIPTION = '把 Bitget、OKX、Binance、Bybit、Gate 的双币赢按到期日和目标价对齐，同一档谁的年化更高，一眼看清。只比价，跳转到各家申购页，不下单。';

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: TITLE,
  alternateName: 'Dual APR Compare',
  url: SITE,
  description: DESCRIPTION,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Web',
  inLanguage: ['zh-CN', 'en'],
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', 'price': '0', 'priceCurrency': 'USD' },
  featureList: [
    'Bitget、OKX、Binance、Bybit、Gate 双币赢年化对齐',
    '低买与高卖',
    '按到期日和目标价比较',
    '收益试算',
  ],
};

export const viewport: Viewport = {
  themeColor: '#14161a',
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: TITLE, template: `%s` },
  description: DESCRIPTION,
  applicationName: TITLE,
  keywords: [
    '双币赢',
    '双币投资',
    '年化对比',
    'APR',
    '低买',
    '高卖',
    'Dual Investment',
    'Bitget',
    'OKX',
    'Binance',
    'Bybit',
    'Gate',
  ],
  authors: [{ name: TITLE, url: SITE }],
  creator: TITLE,
  publisher: TITLE,
  category: 'finance',
  alternates: {
    canonical: '/',
    languages: { 'zh-CN': '/', en: '/' },
  },
  openGraph: {
    type: 'website',
    locale: 'zh_CN',
    alternateLocale: ['en_US'],
    url: '/',
    siteName: TITLE,
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: {
    card: 'summary',
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
  },
  formatDetection: { telephone: false, email: false, address: false },
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
        {children}
      </body>
    </html>
  );
}
