import { useState } from 'react';
import { Mail, Phone } from 'lucide-react';
import PublicHeader from '../components/PublicHeader';
import { useTranslation } from '../../../i18n';
import {
  useGetPublicContactQuery,
  useSubmitInquiryMutation,
} from '../contactApi';

const initialForm = {
  name: '',
  email: '',
  phone: '',
  category: 'GENERAL',
  subject: '',
  message: '',
};
export default function PublicContactPage() {
  const { t } = useTranslation();
  const { data, isLoading } = useGetPublicContactQuery();
  const [submit, state] = useSubmitInquiryMutation();
  const [form, setForm] = useState(initialForm);
  const [success, setSuccess] = useState(null);
  const [error, setError] = useState('');
  const contact = data?.data || {};
  const update = (key, value) =>
    setForm((current) => ({ ...current, [key]: value }));
  const onSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess(null);
    try {
      const result = await submit(form).unwrap();
      const inquiry = result?.data?.inquiry;
      setSuccess(
        inquiry?.reference
          ? { reference: inquiry.reference, token: inquiry.guestAccessToken }
          : true,
      );
      setForm(initialForm);
    } catch (requestError) {
      setError(requestError?.data?.message || t('contact.submitError'));
    }
  };
  return (
    <main className="min-h-screen bg-app-bg text-text">
      <PublicHeader />
      <section className="mx-auto max-w-6xl px-5 py-14 md:px-10 md:py-20">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-champagne-dark">
            {t('contact.eyebrow')}
          </p>
          <h1 className="mt-3 font-heading text-4xl font-bold text-brand md:text-5xl">
            {t('contact.title')}
          </h1>
          <p className="mt-5 text-base leading-7 text-text-secondary">
            {t('contact.description')}
          </p>
        </div>
        <div className="mt-10 grid gap-8 lg:grid-cols-[0.8fr_1.2fr]">
          <aside className="rounded-card bg-deep-plum p-7 text-text shadow-card">
            <h2 className="font-heading text-2xl font-bold text-brand">
              {contact.hotelName || 'Gethéva Hotel'}
            </h2>
            {isLoading ? (
              <p className="mt-5 text-sm text-text-secondary" role="status">
                {t('contact.loading')}
              </p>
            ) : (
              <div className="mt-6 space-y-5 text-sm text-text-secondary">
                {contact.contactEmail && (
                  <p className="flex gap-3">
                    <Mail size={18} className="text-brand" />
                    {contact.contactEmail}
                  </p>
                )}
                {contact.contactPhone && (
                  <p className="flex gap-3">
                    <Phone size={18} className="text-brand" />
                    {contact.contactPhone}
                  </p>
                )}
              </div>
            )}
          </aside>
          <form
            onSubmit={onSubmit}
            className="rounded-card border border-border bg-surface p-6 shadow-card md:p-8"
          >
            <h2 className="font-heading text-2xl font-bold text-brand">
              {t('contact.formTitle')}
            </h2>
            {success && (
              <p
                className="mt-4 rounded-control bg-success-soft p-3 text-sm text-success"
                role="status"
              >
                {t('contact.success')}
                <span className="mt-1 block font-semibold">
                  {success === true ? (
                    'Received'
                  ) : (
                    <a
                      className="underline"
                      href={`/inquiries/${success.reference}?token=${success.token}`}
                    >
                      Continue with reference {success.reference}
                    </a>
                  )}
                </span>
              </p>
            )}
            {error && (
              <p
                className="mt-4 rounded-control bg-danger-soft p-3 text-sm text-danger"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {[
                ['name', 'Name'],
                ['email', 'Email'],
                ['phone', 'Phone'],
              ].map(([key, label]) => (
                <label key={key}>
                  <span className="mb-1 block text-sm font-semibold">
                    {t(`contact.${key}`) || label}
                  </span>
                  <input
                    required={key !== 'phone'}
                    type={key === 'email' ? 'email' : 'text'}
                    value={form[key]}
                    onChange={(e) => update(key, e.target.value)}
                    className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5"
                  />
                </label>
              ))}
              <label>
                <span className="mb-1 block text-sm font-semibold">
                  {t('contact.category')}
                </span>
                <select
                  value={form.category}
                  onChange={(e) => update('category', e.target.value)}
                  className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5"
                >
                  <option value="GENERAL">General</option>
                  <option value="RESERVATION">Reservation</option>
                  <option value="EVENT">Event</option>
                </select>
              </label>
            </div>
            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-semibold">
                {t('contact.subject')}
              </span>
              <input
                value={form.subject}
                onChange={(e) => update('subject', e.target.value)}
                className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5"
              />
            </label>
            <label className="mt-4 block">
              <span className="mb-1 block text-sm font-semibold">
                {t('contact.message')}
              </span>
              <textarea
                required
                minLength={10}
                maxLength={3000}
                rows="6"
                value={form.message}
                onChange={(e) => update('message', e.target.value)}
                className="w-full rounded-control border border-border bg-surface-muted px-3 py-2.5"
              />
            </label>
            <button
              type="submit"
              disabled={state.isLoading}
              className="mt-6 rounded-control bg-brand px-5 py-3 text-sm font-semibold text-deep-plum disabled:opacity-50"
            >
              {state.isLoading ? t('contact.sending') : t('contact.send')}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
