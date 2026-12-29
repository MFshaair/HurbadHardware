'use client';

import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { AddToCartButton } from '@/components/cart/add-to-cart-button';
import { Markdown } from '@/components/ui/markdown';
import { Link } from '@/lib/i18n/navigation';
import { formatMoney } from '@/lib/money';
import type { ChatBubble } from './use-assistant-chat';

export function AssistantMessage({ message }: { message: ChatBubble }) {
  const t = useTranslations('assistant');
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-lg rounded-br-sm bg-primary px-3 py-2 text-on-primary">
          <span className="sr-only">
            {t('youLabel')}
            {': '}
          </span>
          {message.text}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <span className="sr-only">
        {t('assistantLabel')}
        {': '}
      </span>
      {message.errorCode ? (
        <p role="alert" className="rounded-lg bg-soft px-3 py-2 text-danger dark:bg-night-3">
          {t(`errors.${message.errorCode === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'INTERNAL'}`)}
        </p>
      ) : (
        message.text.length > 0 && (
          <div className="max-w-[85%] rounded-lg rounded-bl-sm bg-soft px-3 py-2 dark:bg-night-3">
            <Markdown>{message.text}</Markdown>
          </div>
        )
      )}

      {message.products.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {message.products.map((product) => (
            <li
              key={product.slug}
              className="space-y-2 rounded-lg border border-hairline p-2 dark:border-hairline-dark"
            >
              <Link href={`/p/${product.slug}`} className="block">
                <div className="relative aspect-square bg-soft dark:bg-night-3">
                  {product.image !== null && (
                    <Image
                      src={product.image.url}
                      alt={product.image.alt}
                      fill
                      sizes="(max-width:640px) 46vw, 23vw"
                      className="object-contain p-2"
                    />
                  )}
                </div>
                <h3 className="mt-2 text-sm font-medium">{product.name}</h3>
                <p className="mt-1 font-semibold">{formatMoney(product.price.price)}</p>
              </Link>
              <AddToCartButton variantId={product.defaultVariantId} availability={product.availability} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
