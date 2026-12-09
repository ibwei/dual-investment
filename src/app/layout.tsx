import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '双币引导',
  description: '把 Bitget、OKX、Binance、Bybit、Gate 的双币赢按到期日和目标价对齐，比较年化。数据仅供参考。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
