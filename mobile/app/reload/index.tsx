import { useMutation } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Lock } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { api, describeError } from '@/api/client';
import { useCards, usePaymentMethods } from '@/api/hooks';
import type { Topup } from '@/api/types';
import { AmountChip } from '@/components/AmountChip';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { PaymentRow } from '@/components/PaymentRow';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, Skeleton } from '@/components/States';
import { rand, toCents } from '@/lib/format';
import { cn } from '@/lib/utils';
import { usePalette } from '@/store/settings';

const MIN_CENTS = 1000;
const MAX_CENTS = 200000;
const AMOUNTS = ['20', '50', '100', '200', '500'];

function amountProblem(text: string): string | null {
  if (text.trim() === '') return 'Enter an amount';
  const cents = toCents(text.trim());
  if (cents === null) return 'Use numbers only, with up to two decimals';
  if (cents < MIN_CENTS) return 'The minimum reload is R10.00';
  if (cents > MAX_CENTS) return 'The maximum reload is R2,000.00';
  return null;
}

/** A new key for each set of details; the same key when Pay is pressed again. */
const newKey = () => `rl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;

export default function ReloadScreen() {
  const colors = usePalette();
  const params = useLocalSearchParams<{ cardId?: string }>();
  const cards = useCards();
  const methods = usePaymentMethods();
  const active = (cards.data?.items ?? []).filter((c) => c.status === 'ACTIVE');
  const [cardId, setCardId] = useState(params.cardId);
  const card = active.find((c) => c.id === cardId) ?? active[0];
  const [amount, setAmount] = useState('50');
  const [method, setMethod] = useState<string | null>(null);
  const chosen = method ?? methods.data?.[0]?.id;

  const problem = amountProblem(amount);
  const cents = toCents(amount.trim());
  const offline = !!cards.data?.savedAt;
  // Same details, same key: pressing Pay twice makes one reload.
  const key = useMemo(() => newKey(), [card?.accountId, cents, chosen]); // eslint-disable-line react-hooks/exhaustive-deps

  const pay = useMutation({
    mutationFn: () =>
      api.post<Topup>(
        '/topups',
        { accountId: card!.accountId, amount: (cents! / 100).toFixed(2), method: chosen },
        { headers: { 'Idempotency-Key': key } },
      ),
    onSuccess: async (topup) => {
      router.replace(`/reload/${topup.id}`);
      if (topup.checkoutUrl) await WebBrowser.openAuthSessionAsync(topup.checkoutUrl, Linking.createURL(`/reload/${topup.id}`));
    },
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Reload card" close />

      {cards.isLoading && <Skeleton className="h-24" />}
      {cards.error && !cards.data && <ErrorState message={describeError(cards.error)} onRetry={() => void cards.refetch()} />}
      {cards.data && !card && <EmptyState message="Link an active demo card before reloading." action="Link a card" onAction={() => router.replace('/cards/link')} />}

      {card && (
        <>
          {active.length > 1 ? (
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
              {active.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setCardId(c.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: c.id === card.id }}
                  className={cn('min-h-[48px] justify-center rounded-xl border px-3', c.id === card.id ? 'border-reaBlue bg-reaBlue/10' : 'border-line/10 bg-surface')}
                >
                  <Text className="text-xs font-bold text-ink">•••• {c.last4}</Text>
                  <Text className="text-xs text-quiet">R{c.balance.amount}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View className="flex-row items-center justify-between">
              <Text className="text-xs font-medium text-quiet">Card •••• {card.last4}</Text>
              <Text className="text-sm font-bold text-reaBlue">Balance R{card.balance.amount}</Text>
            </View>
          )}

          {/* Amount */}
          <View className="gap-4 rounded-3xl border border-line/5 bg-surface p-5">
            <Text className="text-xs font-semibold uppercase tracking-wider text-quiet">Amount (ZAR)</Text>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
              {AMOUNTS.map((a) => (
                // A chip stays highlighted only while the typed amount matches it.
                <AmountChip key={a} amount={a} selected={cents === Number(a) * 100} onPress={() => setAmount(a)} />
              ))}
            </View>
            <View>
              <View className={cn('flex-row items-center rounded-2xl border bg-bgDeep px-4', problem ? 'border-danger' : 'border-line/15')}>
                <Text className="text-lg font-bold text-quiet">R</Text>
                <TextInput
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  inputMode="decimal"
                  maxLength={8}
                  placeholder="Custom amount"
                  placeholderTextColor={colors.quiet}
                  accessibilityLabel="Reload amount in rand, R10 to R2,000"
                  className="min-h-[52px] flex-1 pl-2 text-lg font-bold text-ink"
                />
              </View>
              <Text className={cn('mt-1.5 text-xs', problem ? 'text-danger' : 'text-quiet')}>{problem ?? 'From R10.00 to R2,000.00'}</Text>
            </View>
          </View>

          {/* Methods */}
          <View className="gap-2.5">
            <Text className="px-1 text-xs font-semibold uppercase tracking-wider text-quiet">Simulated payment methods</Text>
            {methods.isLoading && <Skeleton className="h-40" />}
            <View className="gap-2" accessibilityRole="radiogroup">
              {methods.data?.map((m) => <PaymentRow key={m.id} {...m} selected={chosen === m.id} onPress={() => setMethod(m.id)} />)}
            </View>
            <Text className="px-1 text-xs text-quiet">All methods open the same demo checkout. No real money moves.</Text>
          </View>

          {pay.error && (
            <Text className="text-sm text-danger" accessibilityRole="alert">
              {describeError(pay.error)}
            </Text>
          )}
          {offline && <Text className="text-sm text-warning">You&apos;re offline. Reloads need a connection.</Text>}

          <Button
            tone="orange"
            disabled={!!problem || !chosen || offline}
            loading={pay.isPending}
            label={problem || cents === null ? 'Pay (demo)' : `Pay ${rand(cents)} (demo)`}
            icon={<Lock size={16} color={colors.onOrange} />}
            accessibilityHint="Opens the demo checkout in a browser"
            onPress={() => pay.mutate()}
          />
        </>
      )}
    </Screen>
  );
}
