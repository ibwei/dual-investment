import { DualApp } from '@/components/DualApp';
import { I18nProvider } from '@/lib/i18n';

export default function Page() {
  return (
    <I18nProvider>
      <DualApp />
    </I18nProvider>
  );
}
