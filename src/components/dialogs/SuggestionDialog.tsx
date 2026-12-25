import { useState } from 'react';
import type { FormEvent } from 'react';
import { Dialog } from '@/components/shared/Dialog';
import { useUIStore } from '@/store/ui-store';
import { useTranslation } from '@/utils/i18n';

/** Turns submissions into email, so the app needs no server of its own. */
const FORMSUBMIT_URL = 'https://formsubmit.co/ajax/aad1972@gmail.com';

export default function SuggestionDialog() {
  const close = () => useUIStore.getState().setSuggestionDialogOpen(false);
  const t = useTranslation();
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    // Only bots fill in the hidden field.
    if (!message.trim() || status === 'sending' || field('_honey')) return;
    setStatus('sending');
    try {
      const response = await fetch(FORMSUBMIT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: field('name') || '(anonymous)',
          email: field('email') || '(not provided)',
          message: message.trim(),
          _subject: 'EasyPlans — New Suggestion',
          _template: 'table',
        }),
      });
      setStatus(response.ok ? 'sent' : 'error');
    } catch {
      setStatus('error');
    }
  }

  if (status === 'sent') {
    return (
      <Dialog
        title={t('suggestion.thankYou')}
        onClose={close}
        className="is-small"
        footer={<button type="button" className="ep-btn-primary" onClick={close}>{t('support.close')}</button>}
      >
        <p role="status">{t('suggestion.received')}</p>
      </Dialog>
    );
  }

  const optional = <span className="ep-optional">({t('suggestion.optional')})</span>;
  return (
    <Dialog
      title={t('suggestion.title')}
      onClose={close}
      className="is-small"
      footer={(
        <>
          <button type="button" className="ep-btn-secondary" onClick={close}>{t('dialog.cancel')}</button>
          <button type="submit" form="suggestion-form" className="ep-btn-primary" disabled={status === 'sending' || !message.trim()}>
            {t(status === 'sending' ? 'suggestion.sending' : 'suggestion.send')}
          </button>
        </>
      )}
    >
      <form id="suggestion-form" className="ep-form" onSubmit={(event) => { void submit(event); }}>
        <p>{t('suggestion.subtitle')}</p>
        <input type="text" name="_honey" hidden tabIndex={-1} autoComplete="off" />
        <label>
          <span>{t('suggestion.message')}</span>
          <textarea
            className="ep-input"
            rows={5}
            required
            autoFocus
            value={message}
            placeholder={t('suggestion.messagePlaceholder')}
            onChange={(event) => setMessage(event.target.value)}
          />
        </label>
        <label>
          <span>{t('suggestion.name')} {optional}</span>
          <input className="ep-input" type="text" name="name" autoComplete="name" />
        </label>
        <label>
          <span>{t('suggestion.email')} {optional}</span>
          <input className="ep-input" type="email" name="email" autoComplete="email" placeholder={t('suggestion.emailPlaceholder')} />
        </label>
        <p className="ep-note">{t('suggestion.privacy')}</p>
        {status === 'error' && <p role="alert" className="ep-error">{t('suggestion.error')}</p>}
      </form>
    </Dialog>
  );
}
