import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, ShoppingBag, UtensilsCrossed } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import LanguageSelector from '../../../components/ui/LanguageSelector';
import { useTranslation } from '../../../i18n';
import { useGetPublicMenuQuery } from '../publicRestaurantApi';
import {
  useGetPublicTableQuery,
  useStartRestaurantOrderSessionMutation,
  useSubmitRestaurantOrderMutation,
} from '../../restaurant/restaurantWorkflowApi';
import { PricingToggle } from '../../pricing/pricing.jsx';
import { formatMoney, inclusiveAmount } from '../../pricing/pricingUtils.js';
import { resolveImageUrl } from '../../../services/api/imageUrl';

const key = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
const UNCAT = '__uncategorized__';
const localized = (value, language, fallback = '') => {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  return (
    value[language] ||
    value.en ||
    value.am ||
    Object.values(value).find(Boolean) ||
    fallback
  );
};
const categoryKey = (item) =>
  localized(item?.category, 'en', '').trim() || UNCAT;

function MenuCard({ item, language, price, currency, onAdd, added, t }) {
  const [imageFailed, setImageFailed] = useState(false);
  const name = localized(item.name, language, t('publicRestaurant.menu'));
  const description = localized(item.description, language, '');
  const image = imageFailed ? '' : resolveImageUrl(item.image);
  const available = item.isAvailable !== false && item.isActive !== false;
  const indicators = [
    'fasting',
    'vegetarian',
    'spicy',
    'popular',
    'special',
  ].filter((field) => item[field] === true);
  return (
    <article className="overflow-hidden rounded-card border border-[#3b3429] bg-[#1b1917] shadow-[0_14px_40px_rgba(0,0,0,0.2)] transition-colors hover:border-[#b99755]">
      <div className="relative aspect-[4/3] overflow-hidden bg-surface-soft">
        {image ? (
          <img
            src={image}
            alt={t('publicRestaurant.imageAlt', { name })}
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[#b99755]/60">
            <UtensilsCrossed size={42} aria-hidden="true" />
          </div>
        )}
        {!available && (
          <span className="absolute left-3 top-3 rounded-full bg-[#171513]/90 px-3 py-1 text-xs font-semibold text-[#b9b0a2]">
            {t('publicRestaurant.unavailable')}
          </span>
        )}
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-heading text-lg font-bold text-[#f4eddf]">
            {name}
          </h3>
          <strong className="shrink-0 text-sm text-[#d4af67]">
            {formatMoney(price(item.price), currency)}
          </strong>
        </div>
        {description && (
          <p className="mt-2 line-clamp-3 text-sm leading-6 text-[#a9a198]">
            {description}
          </p>
        )}
        {indicators.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {indicators.map((indicator) => (
              <span
                key={indicator}
                className="rounded-full border border-[#6c5731] bg-[#2a241b] px-2.5 py-1 text-xs font-medium text-[#d4af67]"
              >
                {t(`publicRestaurant.${indicator}`)}
              </span>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={() => onAdd(item)}
          disabled={!available}
          className="mt-4 w-full rounded-control bg-[#c9a45b] px-4 py-2.5 text-sm font-semibold text-[#171513] transition hover:bg-[#dfbd79] focus:outline-none focus:ring-2 focus:ring-[#d4af67]/40 disabled:cursor-not-allowed disabled:bg-[#39342d] disabled:text-[#8f887e]"
        >
          {added
            ? t('publicRestaurant.added', { name })
            : t('publicRestaurant.add')}
        </button>
      </div>
    </article>
  );
}

export default function PublicRestaurantOrderingPage() {
  const { tableToken } = useParams();
  const navigate = useNavigate();
  const { language, t } = useTranslation();
  const table = useGetPublicTableQuery(tableToken);
  const menu = useGetPublicMenuQuery();
  const [startSession] = useStartRestaurantOrderSessionMutation();
  const [submitOrder, submitState] = useSubmitRestaurantOrderMutation();
  const [cart, setCart] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem(`restaurant-cart:${tableToken}`) || '[]',
      );
    } catch {
      return [];
    }
  });
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [addedItemId, setAddedItemId] = useState('');
  const [showInclusive, setShowInclusive] = useState(
    () => localStorage.getItem('getheva:show-prices-with-taxes') !== 'false',
  );
  const items = useMemo(() => menu.data?.data?.menuItems || [], [menu.data]);
  const pricing = useMemo(() => menu.data?.data?.pricing || {}, [menu.data]);
  useEffect(() => {
    localStorage.setItem(`restaurant-cart:${tableToken}`, JSON.stringify(cart));
  }, [cart, tableToken]);
  const price = useCallback(
    (base) =>
      showInclusive ? inclusiveAmount(base, pricing) : Number(base || 0),
    [pricing, showInclusive],
  );
  const itemName = (item) =>
    localized(item?.name, language, t('publicRestaurant.menu'));
  const categories = useMemo(() => {
    const seen = new Set();
    return items
      .map((item) => ({
        key: categoryKey(item),
        label: localized(
          item.category,
          language,
          t('publicRestaurant.uncategorized'),
        ),
      }))
      .filter((category) => !seen.has(category.key) && seen.add(category.key));
  }, [items, language, t]);
  const visibleItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return items.filter((item) => {
      const categoryMatches =
        selectedCategory === 'ALL' || categoryKey(item) === selectedCategory;
      const searchable = [
        localized(item.name, language, ''),
        localized(item.description, language, ''),
        localized(item.category, language, ''),
      ]
        .join(' ')
        .toLocaleLowerCase();
      return categoryMatches && (!query || searchable.includes(query));
    });
  }, [items, language, search, selectedCategory]);
  const subtotal = useMemo(
    () =>
      cart.reduce((sum, item) => sum + price(item.price) * item.quantity, 0),
    [cart, price],
  );
  const add = (item) => {
    setCart((current) => {
      const found = current.find((entry) => entry.menuItemId === item._id);
      return found
        ? current.map((entry) =>
            entry.menuItemId === item._id
              ? { ...entry, quantity: entry.quantity + 1 }
              : entry,
          )
        : [
            ...current,
            {
              menuItemId: item._id,
              name: itemName(item),
              price: item.price,
              quantity: 1,
            },
          ];
    });
    setAddedItemId(item._id);
    setTimeout(() => setAddedItemId(''), 1600);
  };
  const change = (id, delta) =>
    setCart((current) =>
      current
        .map((item) =>
          item.menuItemId === id
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  const toggle = (value) => {
    setShowInclusive(value);
    localStorage.setItem('getheva:show-prices-with-taxes', String(value));
  };
  const placeOrder = async () => {
    setMessage('');
    try {
      const session = await startSession({
        tableToken,
        idempotencyKey: key(),
      }).unwrap();
      const result = await submitOrder({
        idempotencyKey: key(),
        body: {
          sessionToken:
            session.data?.sessionToken || session.data?.data?.sessionToken,
          items: cart.map(({ menuItemId, quantity }) => ({
            menuItemId,
            quantity,
          })),
          customerNotes: notes,
        },
      }).unwrap();
      const tracking =
        result.data?.trackingToken || result.data?.order?.trackingToken;
      if (!tracking) throw new Error('Tracking token unavailable');
      navigate(`/restaurant/orders/${tracking}`);
    } catch (error) {
      setMessage(error?.data?.message || t('publicRestaurant.submitError'));
    }
  };
  if (table.isLoading || menu.isLoading)
    return (
      <main
        className="min-h-screen bg-[#11100f] p-6 text-[#a9a198]"
        role="status"
      >
        {t('publicRestaurant.loading')}
      </main>
    );
  if (table.isError || !table.data?.data?.table)
    return (
      <main className="min-h-screen bg-[#11100f] p-6 text-[#a9a198]">
        {t('publicRestaurant.unavailableTable')}
      </main>
    );
  return (
    <main className="min-h-screen overflow-x-hidden bg-[#faf8f3] text-[#f4eddf]">
      <header className="border-b border-[#302b25] bg-[#11100f] text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-5 py-4 md:px-10">
          <p className="font-heading text-lg font-bold">
            {t('publicRestaurant.restaurantName')}
          </p>

          <LanguageSelector variant="dark" />
        </div>
        <div className="mx-auto max-w-7xl px-5 pb-8 pt-3 md:px-10 md:pb-10">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#d4af67]">
            {t('publicRestaurant.menu')}
          </p>
          <h1 className="mt-2 font-heading text-3xl font-bold md:text-4xl">
            {t('publicRestaurant.table', {
              number: table.data.data.table.tableNumber,
            })}
          </h1>
          <p className="mt-2 text-sm text-white/75">
            {t('publicRestaurant.menuIntro')}
          </p>
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 pb-32 md:px-10 md:py-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section id="restaurant-menu" className="min-w-0">
          <div className="rounded-card border border-[#3b3829] bg-[#191716] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.18)]">
            <label
              htmlFor="restaurant-menu-search"
              className="mb-2 block text-sm font-semibold text-[#e9e0d0]"
            >
              {t('publicRestaurant.search')}
            </label>
            <div className="relative">
              <Search
                size={18}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#91877b]"
              />
              <input
                id="restaurant-menu-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('publicRestaurant.searchPlaceholder')}
                className="w-full rounded-control border border-[#443b31] bg-[#11100f] py-3 pl-10 pr-3 text-sm text-[#f4eddf] placeholder:text-[#81796e] focus:border-[#b99755] focus:outline-none focus:ring-2 focus:ring-[#d4af67]/20"
              />
            </div>
            <div className="mt-3">
              <PricingToggle
                value={showInclusive}
                onChange={toggle}
                label={t('publicRestaurant.priceToggle')}
                labelClassName="text-[#d9d0c2]"
              />
              <p className="mt-2 text-xs text-[#968d82]">
                {t(
                  showInclusive
                    ? 'publicRestaurant.priceIncludes'
                    : 'publicRestaurant.priceExcludes',
                )}
              </p>
            </div>
          </div>
          {categories.length > 0 && (
            <nav
              className="mt-5 overflow-x-auto pb-1"
              aria-label={t('publicRestaurant.categories')}
            >
              <div className="flex min-w-max gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  aria-pressed={selectedCategory === 'ALL'}
                  className={`rounded-full px-4 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#d4af67]/30 ${selectedCategory === 'ALL' ? 'bg-[#c9a45b] text-[#7e6c47]' : 'border border-[#181715] bg-transparent text-[#a3907b]'}`}
                >
                  {t('publicRestaurant.allCategories')}
                </button>
                {categories.map((category) => (
                  <button
                    type="button"
                    key={category.key}
                    onClick={() => setSelectedCategory(category.key)}
                    aria-pressed={selectedCategory === category.key}
                    className={`rounded-full px-4 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#d4af67]/30 ${selectedCategory === category.key ? 'bg-[#c9a45b] text-[#171513]' : 'border border-[#443b31] bg-transparent text-[#aaa095]'}`}
                  >
                    {category.label}
                  </button>
                ))}
              </div>
            </nav>
          )}
          <div className="mt-6 flex items-center justify-between gap-3">
            <h2 className="font-heading text-2xl font-bold text-[#e8b651]">
              {t('publicRestaurant.menu')}
            </h2>
            <span className="text-sm text-[#b6700e]">
              {visibleItems.length}
            </span>
          </div>
          {visibleItems.length === 0 ? (
            <p className="mt-5 rounded-card border border-[#3b3429] bg-[#191816] p-8 text-center text-sm text-[#a9a198]">
              {items.length === 0
                ? t('publicRestaurant.emptyMenu')
                : t('publicRestaurant.noMatches')}
            </p>
          ) : (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {visibleItems.map((item) => (
                <MenuCard
                  key={item._id}
                  item={item}
                  language={language}
                  price={price}
                  currency={pricing.currency}
                  onAdd={add}
                  added={addedItemId === item._id}
                  t={t}
                />
              ))}
            </div>
          )}
        </section>
        <aside
          id="restaurant-cart"
          className="h-fit rounded-card border border-[#3b3429] bg-[#191816] p-5 shadow-[0_14px_40px_rgba(0,0,0,0.2)] lg:sticky lg:top-5"
        >
          <h2 className="font-heading text-xl font-bold text-[#f4eddf]">
            {t('publicRestaurant.order')}
          </h2>
          {!cart.length ? (
            <p className="mt-4 text-sm text-[#a9a198]">
              {t('publicRestaurant.cartEmpty')}
            </p>
          ) : (
            <>
              <div className="mt-4 space-y-3">
                {cart.map((item) => (
                  <div
                    key={item.menuItemId}
                    className="border-b border-border pb-3"
                  >
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 flex-1 font-medium">
                        {item.name}
                      </span>
                      <span className="font-semibold">
                        {formatMoney(
                          price(item.price) * item.quantity,
                          pricing.currency,
                        )}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => change(item.menuItemId, -1)}
                        aria-label={t('publicRestaurant.decrease', {
                          name: item.name,
                        })}
                        className="h-8 w-8 rounded-full border border-[#5a4c36] text-lg leading-none text-[#d4af67] focus:outline-none focus:ring-2 focus:ring-[#d4af67]/30"
                      >
                        −
                      </button>
                      <span className="min-w-5 text-center text-sm font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => change(item.menuItemId, 1)}
                        aria-label={t('publicRestaurant.increase', {
                          name: item.name,
                        })}
                        className="h-8 w-8 rounded-full border border-[#5a4c36] text-lg leading-none text-[#d4af67] focus:outline-none focus:ring-2 focus:ring-[#d4af67]/30"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                placeholder={t('publicRestaurant.specialInstructions')}
                className="mt-4 min-h-24 w-full rounded-control border border-[#443b31] bg-[#11100f] p-3 text-sm text-[#f4eddf] placeholder:text-[#81796e] focus:border-[#b99755] focus:outline-none focus:ring-2 focus:ring-[#d4af67]/20"
              />
              <div className="mt-4 border-t border-[#3b3429] pt-4">
                <div className="flex justify-between font-bold">
                  <span className="text-[#aaa095]">
                    {t('publicRestaurant.displayedSubtotal')}
                  </span>
                  <span className="text-[#f4eddf]">
                    {formatMoney(subtotal, pricing.currency)}
                  </span>
                </div>
                <p className="mt-2 text-xs text-[#8f887e]">
                  {t('publicRestaurant.serverTotalNote')}
                </p>
              </div>
              <button
                type="button"
                onClick={placeOrder}
                disabled={submitState.isLoading}
                className="mt-4 w-full rounded-control bg-[#c9a45b] px-4 py-3 font-semibold text-[#171513] focus:outline-none focus:ring-2 focus:ring-[#d4af67]/40 disabled:cursor-wait disabled:opacity-50"
              >
                {submitState.isLoading
                  ? t('publicRestaurant.submitting')
                  : t('publicRestaurant.placeOrder')}
              </button>
              {message && (
                <p
                  className="mt-3 rounded-control border border-[#734a43] bg-[#321f1d] p-3 text-sm text-[#f0b3a8]"
                  role="alert"
                >
                  {message}
                </p>
              )}
            </>
          )}
        </aside>
      </div>
      <div className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#3b3429] bg-[#171513]/95 p-2 shadow-[0_-12px_30px_rgba(0,0,0,0.35)] backdrop-blur lg:hidden">
        <nav
          className="mx-auto grid max-w-7xl grid-cols-2 gap-2"
          aria-label={t('publicRestaurant.menu')}
        >
          <a
            href="#restaurant-menu"
            className="flex items-center justify-center gap-2 rounded-control px-3 py-2 text-xs font-semibold text-[#d4af67]"
          >
            <UtensilsCrossed size={16} aria-hidden="true" />
            {t('publicRestaurant.menu')}
          </a>
          <a
            href="#restaurant-cart"
            className="flex items-center justify-center gap-2 rounded-control bg-[#2a241b] px-3 py-2 text-xs font-semibold text-[#f4eddf]"
          >
            <ShoppingBag size={16} aria-hidden="true" />
            {t('publicRestaurant.order')} ·{' '}
            {cart.reduce((sum, item) => sum + item.quantity, 0)} ·{' '}
            {formatMoney(subtotal, pricing.currency)}
          </a>
        </nav>
      </div>
    </main>
  );
}
