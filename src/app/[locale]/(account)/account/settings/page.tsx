import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/lib/money';
import { auth } from '@/lib/auth';
import { redirect } from '@/lib/i18n/navigation';
import { db } from '@/lib/db';
import { DELETION_GRACE_DAYS, toUserDTO } from '@/features/users';
import { ProfileForm } from '@/components/account/profile-form';
import { PhoneChangeDialog } from '@/components/account/phone-change-dialog';
import { DeleteAccountDialog } from '@/components/account/delete-account-dialog';

export const dynamic = 'force-dynamic';

interface Props {
  params: Promise<{ locale: Locale }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'account.settings' });
  return { title: t('title'), robots: { index: false, follow: false } };
}

export default async function SettingsPage({ params }: Props) {
  const { locale } = await params;
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- pinned Next.js 15 / next-intl 4 API; root-params requires a newer Next.js major.
  setRequestLocale(locale);

  const session = await auth();
  if (!session) {
    redirect({ href: { pathname: '/sign-in', query: { next: '/account/settings' } }, locale });
    return null;
  }

  const [t, tDelete, user] = await Promise.all([
    getTranslations('account.settings'),
    getTranslations('account.delete'),
    db.user.findUniqueOrThrow({ where: { id: session.user.id } }),
  ]);
  const dto = toUserDTO(user);
  const scrubAt =
    user.deletionRequestedAt === null
      ? null
      : new Date(user.deletionRequestedAt.getTime() + DELETION_GRACE_DAYS * 86_400_000).toISOString();

  return (
    <div className="space-y-10">
      <section>
        <h2 className="font-display text-2xl font-bold">{t('title')}</h2>
        <div className="mt-4 rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark">
          <ProfileForm user={dto} />
        </div>
      </section>
      <section>
        <h3 className="font-display text-xl font-bold">{t('phone')}</h3>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark">
          <p className="font-mono text-sm">{dto.phone ?? t('noPhone')}</p>
          <PhoneChangeDialog currentPhone={dto.phone} country={user.country} />
        </div>
      </section>
      <section>
        <h3 className="font-display text-xl font-bold text-danger">{tDelete('sectionTitle')}</h3>
        <div className="mt-3 rounded-lg border border-hairline bg-card p-5 dark:border-hairline-dark">
          <p className="mb-3 text-sm text-ink-2 dark:text-on-dark-2">{tDelete('sectionBody')}</p>
          <DeleteAccountDialog scrubAt={scrubAt} />
        </div>
      </section>
    </div>
  );
}
