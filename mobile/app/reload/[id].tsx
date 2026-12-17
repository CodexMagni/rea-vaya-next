import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Check, CircleAlert, Clock, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { describeError } from '@/api/client';
import { useRefreshMoney, useTopup } from '@/api/hooks';
import type { TopupStatus } from '@/api/types';
import { Button } from '@/components/Button';
import { DemoBadge } from '@/components/DemoBadge';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { ErrorState, Skeleton } from '@/components/States';
import { rand, toCents } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useCountUp } from '@/lib/useCountUp';
import { cn } from '@/lib/utils';
import { usePalette } from '@/store/settings';

type StepState = 'done' | 'active' | 'waiting' | 'failed';

/** Where each status sits on the three steps: started, paid, added to card. */
function steps(status: TopupStatus): [StepState, StepState, StepState] {
  switch (status) {
    case 'AWAITING_PAYMENT':
      return ['done', 'active', 'waiting'];
    case 'PAID_CREDIT_PENDING':
      return ['done', 'done', 'active'];
    case 'COMPLETED':
      return ['done', 'done', 'done'];
    case 'REFUNDED':
      return ['done', 'done', 'failed'];
    default:
      return ['done', 'failed', 'waiting'];
  }
}

const FINAL: Partial<Record<TopupStatus, { title: string; body: string }>> = {
  FAILED: { title: 'Payment declined', body: 'Nothing was taken and your balance is unchanged.' },
  CANCELLED: { title: 'Payment cancelled', body: 'Nothing was taken and your balance is unchanged.' },
  EXPIRED: { title: 'Checkout timed out', body: "The checkout wasn't finished in 15 minutes. Nothing was taken." },
  REFUNDED: { title: 'Payment refunded', body: "The operator couldn't add the money to your card, so the payment was refunded in full." },
};

function Step({ state, label, detail }: { state: StepState; label: string; detail?: string }) {
  const colors = usePalette();
  return (
    <View className="flex-row items-center gap-3" accessible accessibilityLabel={`${label}: ${state === 'done' ? 'done' : state === 'active' ? 'in progress' : state === 'failed' ? 'did not happen' : 'waiting'}`}>
      <View
        className={cn(
          'h-9 w-9 items-center justify-center rounded-full',
          state === 'done' && 'bg-success/15',
          state === 'active' && 'bg-reaBlue/15',
          state === 'waiting' && 'bg-surfaceHover',
          state === 'failed' && 'bg-danger/15',
        )}
      >
        {state === 'done' && <Check size={18} color={colors.success} />}
        {state === 'active' && <ActivityIndicator size="small" color={colors.reaBlue} />}
        {state === 'waiting' && <Clock size={16} color={colors.quiet} />}
        {state === 'failed' && <X size={18} color={colors.danger} />}
      </View>
      <View className="flex-1">
        <Text className={cn('text-sm font-semibold', state === 'waiting' ? 'text-quiet' : 'text-ink')}>{label}</Text>
        {detail && <Text className="text-xs text-quiet">{detail}</Text>}
      </View>
    </View>
  );
}

export default function ReloadProgressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = usePalette();
  const [openedAt] = useState(Date.now);
  const { data: t, error, refetch } = useTopup(id, openedAt);
  const refresh = useRefreshMoney();
  const announced = useRef<TopupStatus | null>(null);

  const balanceCents = t ? (toCents(t.account.balance.amount) ?? 0) : 0;
  // Each poll brings the current balance, so it counts up when the money lands.
  const shown = useCountUp(balanceCents);

  useEffect(() => {
    if (!t || announced.current === t.status) return;
    const first = announced.current === null;
    announced.current = t.status;
    if (first && t.status !== 'COMPLETED') return;
    if (t.status === 'COMPLETED') haptic.success();
    if (['FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED'].includes(t.status)) haptic.error();
    void refresh();
  }, [t, refresh]);

  if (error && !t) {
    return (
      <Screen>
        <Header title="Reload" close />
        <ErrorState message={describeError(error)} onRetry={() => void refetch()} />
      </Screen>
    );
  }
  if (!t) {
    return (
      <Screen>
        <Header title="Reload" close />
        <Skeleton className="h-64 rounded-3xl" />
      </Screen>
    );
  }

  const [s1, s2, s3] = steps(t.status);
  const final = FINAL[t.status];
  const slowOperator = t.status === 'PAID_CREDIT_PENDING' && t.creditAttempts > 0;

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title={`Reload R${t.amount}`} close />

      <View className="gap-5 rounded-3xl border border-line/5 bg-surface p-5" accessibilityLiveRegion="polite">
        <View className="flex-row items-center justify-between">
          <Text className="text-xs font-medium text-quiet">
            {t.method} · Card •••• {t.account.last4}
          </Text>
          <DemoBadge />
        </View>
        <Step state={s1} label="Reload started" />
        <Step state={s2} label="Payment confirmed" detail={t.status === 'AWAITING_PAYMENT' ? 'Finish paying in the demo checkout' : undefined} />
        <Step
          state={s3}
          label="Added to your card"
          detail={slowOperator ? "The operator isn't answering. We'll keep trying, and refund you if it doesn't work." : t.status === 'PAID_CREDIT_PENDING' ? 'Telling the operator' : undefined}
        />
      </View>

      {t.status === 'COMPLETED' && (
        <Animated.View entering={ZoomIn.duration(300)} className="items-center gap-1 rounded-3xl border border-success/30 bg-success/10 p-6">
          <Text className="text-xs font-semibold uppercase tracking-wider text-success">New balance</Text>
          <Text className="text-[30px] font-extrabold text-ink" accessibilityLabel={`New balance R${t.account.balance.amount}`}>
            {rand(shown)}
          </Text>
        </Animated.View>
      )}

      {final && (
        <View className="flex-row gap-3 rounded-2xl border border-danger/30 bg-danger/10 p-4" accessibilityRole="alert">
          <CircleAlert size={18} color={colors.danger} />
          <View className="flex-1">
            <Text className="text-sm font-bold text-danger">{final.title}</Text>
            <Text className="text-xs text-quiet">{final.body}</Text>
          </View>
        </View>
      )}

      {t.status === 'AWAITING_PAYMENT' && t.checkoutUrl && (
        <Button tone="orange" label="Open checkout" onPress={() => void WebBrowser.openAuthSessionAsync(t.checkoutUrl!, Linking.createURL(`/reload/${t.id}`))} />
      )}
      {final && t.status !== 'REFUNDED' && <Button label="Try again" onPress={() => router.replace({ pathname: '/reload', params: {} })} />}
      <Button tone="surface" label="Done" onPress={() => router.dismissTo('/')} />
    </Screen>
  );
}
