import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Users } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { PhoneInput, SearchInputWithMic } from '@/components/ui/Inputs';
import {
  Badge,
  Button,
  Card,
  CustomerAvatar,
  EmptyStateCard,
  FilterChip,
  ValueHighlight,
} from '@/components/ui/Primitives';
import { ResponsiveSheet } from '@/components/ui/ResponsiveSheet';
import { formatBalanceDisplay } from '@/lib/money';
import { customerMatchesSearch } from '@/lib/transliterate';
import { useLedger } from '@/state/LedgerContext';
import type { VoiceLocale } from '@/types/ledger';

type FilterMode = 'all' | 'dues' | 'overdue' | 'advance' | 'zero';
type SortMode = 'balance' | 'recent' | 'name';

export function CustomersPage() {
  const { store, metrics, t, uiLanguage, voiceLocale, addCustomer, pushToast } = useLedger();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialFilter = (searchParams.get('filter') as FilterMode) || 'all';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>(initialFilter);
  const [sortBy, setSortBy] = useState<SortMode>('balance');
  const [addOpen, setAddOpen] = useState(searchParams.get('add') === '1');

  // Add Customer form state
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newLang, setNewLang] = useState<VoiceLocale>(voiceLocale);

  useEffect(() => {
    const f = searchParams.get('filter') as FilterMode | null;
    if (f && ['all', 'dues', 'overdue', 'advance', 'zero'].includes(f)) {
      setFilter(f);
    }
  }, [searchParams]);

  const localeTag =
    uiLanguage === 'kn' ? 'kn-IN' : uiLanguage === 'hi' ? 'hi-IN' : 'en-IN';

  const filteredCustomers = useMemo(() => {
    return store.customers
      .map((customer) => ({
        customer,
        aging: metrics.agingByCustomer.get(customer.id)!,
      }))
      .filter(({ customer, aging }) => {
        if (!customerMatchesSearch(customer, search)) return false;
        if (filter === 'dues') return aging.balancePaise > 0;
        if (filter === 'overdue') return aging.overduePaise > 0;
        if (filter === 'advance') return aging.balancePaise < 0;
        if (filter === 'zero') return aging.balancePaise === 0;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'balance') {
          return b.aging.balancePaise - a.aging.balancePaise;
        }
        if (sortBy === 'recent') {
          return (b.aging.lastActivityTs ?? b.customer.createdAt) - (a.aging.lastActivityTs ?? a.customer.createdAt);
        }
        return a.customer.name.localeCompare(b.customer.name);
      });
  }, [store.customers, metrics.agingByCustomer, search, filter, sortBy]);

  const handleCreateCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = addCustomer({
      name: newName.trim(),
      phone: newPhone,
      language: newLang,
    });
    pushToast({ message: `Added ${created.name}`, tone: 'success' });
    setNewName('');
    setNewPhone('');
    setAddOpen(false);
    navigate(`/app/customers/${created.id}`);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl font-bold text-ink">{t('tabCustomers')}</h1>
        <Button variant="primary" size="md" onClick={() => setAddOpen(true)}>
          <Plus className="w-5 h-5" />
          <span>{t('addACustomer')}</span>
        </Button>
      </div>

      {/* Sticky Search + Filter & Sort controls */}
      <div className="sticky top-[61px] lg:top-0 z-20 bg-paper pt-1 pb-2 space-y-2.5">
        <SearchInputWithMic
          value={search}
          onChange={setSearch}
          placeholder={t('searchCustomersPlaceholder')}
          locale={voiceLocale}
        />

        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'all', label: t('filterAll') },
                { id: 'dues', label: t('filterHasDues') },
                { id: 'overdue', label: t('filterOverdue') },
                { id: 'advance', label: t('filterAdvance') },
                { id: 'zero', label: t('filterZero') },
              ] as const
            ).map((chip) => (
              <FilterChip
                key={chip.id}
                active={filter === chip.id}
                onClick={() => {
                  setFilter(chip.id);
                  setSearchParams(chip.id === 'all' ? {} : { filter: chip.id });
                }}
              >
                {chip.label}
              </FilterChip>
            ))}
          </div>

          <select
            aria-label="Sort customers"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            className="min-h-[44px] px-3 rounded-[12px] bg-white border border-mist text-sm font-semibold text-ink"
          >
            <option value="balance">Sort: {t('sortBalance')}</option>
            <option value="recent">Sort: {t('sortRecent')}</option>
            <option value="name">Sort: {t('sortName')}</option>
          </select>
        </div>
      </div>

      {/* Customer List */}
      {filteredCustomers.length === 0 ? (
        <EmptyStateCard
          icon={<Users className="w-6 h-6" />}
          title="No matching customers"
          description={
            search || filter !== 'all'
              ? 'Try clearing your search or switching the filter.'
              : 'Add your first customer or speak a sale to create one.'
          }
          actionLabel={
            search || filter !== 'all' ? 'Show all customers' : t('addACustomer')
          }
          onAction={() => {
            if (search || filter !== 'all') {
              setSearch('');
              setFilter('all');
              setSearchParams({});
            } else {
              setAddOpen(true);
            }
          }}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredCustomers.map(({ customer, aging }) => {
            const bal = formatBalanceDisplay(aging.balancePaise, t('advance'));
            return (
              <Card
                key={customer.id}
                onClick={() => navigate(`/app/customers/${customer.id}`)}
                className="flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CustomerAvatar name={customer.name} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-base text-ink truncate">
                        {customer.name}
                      </span>
                      {aging.overduePaise > 0 && (
                        <Badge variant="overdue">{t('overdue')}</Badge>
                      )}
                      {bal.isAdvance && <Badge variant="advance">{t('advance')}</Badge>}
                    </div>
                    <div className="text-xs text-text-muted mt-0.5">
                      {aging.lastActivityTs
                        ? `Last activity: ${new Date(aging.lastActivityTs).toLocaleDateString(localeTag, { day: 'numeric', month: 'short' })}`
                        : 'No transactions yet'}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div
                    className={`text-xl font-bold font-money ${
                      bal.isAdvance
                        ? 'text-green'
                        : aging.overduePaise > 0
                          ? 'text-chili'
                          : 'text-ink'
                    }`}
                  >
                    <ValueHighlight value={aging.balancePaise}>{bal.text}</ValueHighlight>
                  </div>
                  {aging.overduePaise > 0 && (
                    <div className="text-xs text-chili font-medium">
                      {formatINRSimple(aging.overduePaise)} overdue
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add Customer Sheet */}
      <ResponsiveSheet
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('addACustomer')}
      >
        <form onSubmit={handleCreateCustomer} className="space-y-4">
          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Customer name *
            </label>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Anil Kumar"
              className="w-full min-h-[52px] px-4 rounded-[12px] bg-white border-2 border-mist focus:border-ink outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1">
              Mobile number (optional)
            </label>
            <PhoneInput
              value={newPhone}
              onChange={setNewPhone}
              locale={voiceLocale}
              showVoiceButton={false}
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-ink mb-1.5">
              Reminder language
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <FilterChip active={newLang === 'hi'} onClick={() => setNewLang('hi')}>
                हिन्दी (Hindi)
              </FilterChip>
              <FilterChip active={newLang === 'kn'} onClick={() => setNewLang('kn')}>
                ಕನ್ನಡ (Kannada)
              </FilterChip>
            </div>
          </div>

          <Button type="submit" variant="primary" fullWidth disabled={!newName.trim()}>
            {t('save')}
          </Button>
        </form>
      </ResponsiveSheet>
    </div>
  );
}

function formatINRSimple(paise: number): string {
  return `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
}
