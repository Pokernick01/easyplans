import { useState } from 'react';
import { Dialog } from '@/components/shared/Dialog';
import { Icon } from '@/components/shared/icons';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';

const KOFI_URL = 'https://ko-fi.com/armandoad';
const GITHUB_URL = 'https://github.com/Pokernick01/easyplans';
const SHARE_URL = 'https://easyplans.org';
const APP_VERSION = '1.0.0';

export default function SupportDialog() {
  const close = () => useUIStore.getState().setSupportDialogOpen(false);
  const t = useTranslation();
  const [copied, setCopied] = useState(false);

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: 'EasyPlans', url: SHARE_URL });
      else {
        await navigator.clipboard.writeText(SHARE_URL);
        setCopied(true);
      }
    } catch {
      // The share sheet was closed, or the browser denied the clipboard.
    }
  }

  return (
    <Dialog title="EasyPlans" onClose={close} className="is-small ep-about">
      <p>{t('support.message')}</p>
      <a href={KOFI_URL} target="_blank" rel="noopener noreferrer" className="ep-kofi"><Icon name="heart" size={17} />{t('support.donate')}</a>
      <div className="ep-about-links">
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer" className="ep-btn-secondary">{t('support.github')}</a>
        <button type="button" className="ep-btn-secondary" onClick={() => { void share(); }}>{t(copied ? 'support.copied' : 'support.share')}</button>
        <button
          type="button"
          className="ep-btn-secondary"
          onClick={() => { close(); useUIStore.getState().setSuggestionDialogOpen(true); }}
        >{t('support.suggestions')}</button>
      </div>
      <p className="ep-note">{t('support.madeBy')} Armando Acevedo D. {t('support.version')} {APP_VERSION}</p>
    </Dialog>
  );
}
