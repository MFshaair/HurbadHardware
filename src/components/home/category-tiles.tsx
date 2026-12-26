import {
  CameraIcon,
  CpuIcon,
  HeadphonesIcon,
  LaptopIcon,
  LayoutGridIcon,
  PrinterIcon,
  RouterIcon,
  SmartphoneIcon,
  TabletIcon,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/lib/i18n/navigation';
import type { HomeDataDTO } from '@/features/catalog/dto';

/**
 * Allowlisted lucide icons — `Category.iconName` is admin-editable, so never index dynamically.
 * Keys match the lowercase `iconName` values seeded in `prisma/seed/fixtures/categories.json`.
 */
const ICONS = {
  smartphone: SmartphoneIcon,
  laptop: LaptopIcon,
  tablet: TabletIcon,
  router: RouterIcon,
  cctv: CameraIcon,
  printer: PrinterIcon,
  headphones: HeadphonesIcon,
  cpu: CpuIcon,
} as const;

export async function CategoryTiles({ tiles }: { tiles: HomeDataDTO['categoryTiles'] }) {
  const t = await getTranslations('home');
  if (tiles.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-xl font-semibold text-foreground">{t('shopByCategory')}</h2>
      <ul className="grid grid-cols-4 gap-3 md:grid-cols-8">
        {tiles.map((tile) => {
          const Icon =
            tile.iconName !== null && tile.iconName in ICONS
              ? ICONS[tile.iconName as keyof typeof ICONS]
              : LayoutGridIcon;
          return (
            <li key={tile.path}>
              <Link
                href={`/c/${tile.path}`}
                className="flex h-full flex-col items-center gap-2 rounded-lg border border-hairline bg-card p-3 text-center text-xs text-card-foreground hover:border-primary dark:border-hairline-dark"
              >
                <Icon className="size-6 text-primary" aria-hidden />
                <span className="line-clamp-2">{tile.name}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
