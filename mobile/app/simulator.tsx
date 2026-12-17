import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowUpDown, LogIn, LogOut, Route as RouteIcon, ServerCrash } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { api, describeError } from '@/api/client';
import { useCards, useDashboard, useOperator, useSimulator } from '@/api/hooks';
import type { OperatorState, Station, TripResult } from '@/api/types';
import { useStations } from '@/api/network';
import { Button } from '@/components/Button';
import { DemoBadge } from '@/components/DemoBadge';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/SectionTitle';
import { StationPicker } from '@/components/StationPicker';
import { EmptyState, Skeleton } from '@/components/States';
import { periodPill } from '@/components/StatusPill';
import { Switch } from '@/components/Switch';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/utils';
import { isAdmin, useAuth } from '@/store/auth';
import { usePalette } from '@/store/settings';
import { toast } from '@/store/toast';

function Pick({ label, dot, value, onPress }: { label: string; dot: string; value?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'choose a station'}`}
      className="min-h-[52px] flex-row items-center gap-3 rounded-2xl border border-line/15 bg-bgDeep px-4"
    >
      <View className={`h-2.5 w-2.5 rounded-full ${dot}`} />
      <View>
        <Text className="text-xs text-quiet">{label}</Text>
        <Text className={value ? 'text-sm font-semibold text-ink' : 'text-sm text-quiet'}>{value ?? 'Choose a station'}</Text>
      </View>
    </Pressable>
  );
}

export default function SimulatorScreen() {
  const colors = usePalette();
  const qc = useQueryClient();
  const admin = isAdmin(useAuth((s) => s.roles));
  const stations = useStations();
  const cards = useCards();
  const dashboard = useDashboard();
  const sim = useSimulator();
  const operator = useOperator();
  const active = (cards.data?.items ?? []).filter((c) => c.status === 'ACTIVE');
  const [cardId, setCardId] = useState<string>();
  const card = active.find((c) => c.id === cardId) ?? active[0];
  const [from, setFrom] = useState<Station | null>(null);
  const [to, setTo] = useState<Station | null>(null);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const [last, setLast] = useState<TripResult | null>(null);

  // Is this card on a bus right now?
  const open = dashboard.data?.latestTrip?.status === 'IN_PROGRESS' && dashboard.data.latestTrip.card.id === card?.id ? dashboard.data.latestTrip : null;

  const setOperator = useMutation({
    mutationFn: (s: Partial<OperatorState> & { online: boolean }) => api.put<OperatorState>('/simulator/operator', s),
    onSuccess: (s) => qc.setQueryData(['operator'], s),
    onError: (e) => toast.error(describeError(e)),
  });

  const fail = (e: unknown) => {
    haptic.error();
    toast.error(describeError(e));
  };
  const done = (r: TripResult) => {
    haptic.success();
    setLast(r);
  };

  if (cards.data && !card) {
    return (
      <Screen>
        <Header title="Tap simulator" />
        <EmptyState message="Link an active demo card to simulate trips." action="Link a card" onAction={() => router.push('/cards/link')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Tap simulator" right={<DemoBadge />} />
      <Text className="text-sm text-quiet">
        Pretend to tap your card at a station. Fares use the real 2026/27 distance bands. Nothing here works on a real bus.
      </Text>

      {(cards.isLoading || stations.isLoading) && <Skeleton className="h-48 rounded-3xl" />}

      {card && (
        <>
          {active.length > 1 && (
            <View className="flex-row flex-wrap gap-2">
              {active.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setCardId(c.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: c.id === card.id }}
                  className={cn('min-h-[44px] justify-center rounded-xl border px-3', c.id === card.id ? 'border-reaBlue bg-reaBlue/10' : 'border-line/10 bg-surface')}
                >
                  <Text className="text-xs font-bold text-ink">•••• {c.last4}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <View className="flex-row items-center justify-between rounded-2xl bg-surface px-4 py-3">
            <Text className="text-xs font-medium text-quiet">Card •••• {card.last4}</Text>
            <Text className={cn('text-sm font-bold', card.canTravel ? 'text-ink' : 'text-warning')}>R{card.balance.amount}</Text>
          </View>

          <View className="gap-3 rounded-3xl border border-line/5 bg-surface p-4">
            <View className="flex-row items-center gap-3">
              <View className="flex-1 gap-2">
                <Pick label={open ? 'Tapped in at' : 'From'} dot="bg-reaBlue" value={open ? open.from.name : from?.name} onPress={() => !open && setPicking('from')} />
                <Pick label="To" dot="bg-reaOrange" value={to?.name} onPress={() => setPicking('to')} />
              </View>
              {!open && (
                <Pressable
                  onPress={() => {
                    setFrom(to);
                    setTo(from);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Swap from and to"
                  className="h-12 w-12 items-center justify-center rounded-2xl bg-surfaceHover"
                >
                  <ArrowUpDown size={18} color={colors.reaBlue} />
                </Pressable>
              )}
            </View>

            {open ? (
              <Button
                tone="orange"
                label={to ? `Tap out at ${to.name}` : 'Choose where you get off'}
                disabled={!to}
                loading={sim.tapOut.isPending}
                icon={<LogOut size={16} color={colors.onOrange} />}
                onPress={() => sim.tapOut.mutate({ cardId: card.id, stationId: to!.id }, { onSuccess: done, onError: fail })}
              />
            ) : (
              <>
                <Button
                  label="Simulate my commute"
                  disabled={!from || !to || from.id === to.id}
                  loading={sim.commute.isPending}
                  icon={<RouteIcon size={16} color="#FFFFFF" />}
                  accessibilityHint="Taps in at the first station and out at the second"
                  onPress={() => sim.commute.mutate({ cardId: card.id, originId: from!.id, destinationId: to!.id }, { onSuccess: done, onError: fail })}
                />
                <Button
                  tone="surface"
                  label={from ? `Only tap in at ${from.name}` : 'Only tap in'}
                  disabled={!from}
                  loading={sim.tapIn.isPending}
                  icon={<LogIn size={16} color={colors.reaBlue} />}
                  onPress={() =>
                    sim.tapIn.mutate(
                      { cardId: card.id, stationId: from!.id },
                      {
                        onSuccess: () => {
                          haptic.tap();
                          setLast(null);
                          toast.info(`Tapped in at ${from!.name}`, 'Choose where you get off, then tap out. After 3 hours the highest fare applies.');
                        },
                        onError: fail,
                      },
                    )
                  }
                />
              </>
            )}
            {!card.canTravel && !open && <Text className="text-xs text-warning">You need at least R30.00 to tap in. Reload first.</Text>}
          </View>

          {last && (
            <Animated.View entering={FadeIn.duration(250)} className="gap-2 rounded-3xl border border-success/30 bg-success/10 p-4" accessibilityLiveRegion="polite">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-bold text-ink">{last.status === 'MISSING_TAP_OUT' ? 'Closed with the highest fare' : 'Trip complete'}</Text>
                {periodPill(last.farePeriod)}
              </View>
              <Text className="text-xs text-quiet">
                {last.distanceKm.toFixed(1)} km · charged R{last.fare?.amount ?? '0.00'} · balance R{last.balance.amount}
              </Text>
              <Button size="sm" tone="surface" label="View receipt" onPress={() => router.push(`/transactions/${last.tripId}`)} />
            </Animated.View>
          )}
        </>
      )}

      {admin && operator.data && (
        <View>
          <SectionTitle title="Operator (admin)" />
          <View className="gap-3 rounded-3xl border border-line/5 bg-surface p-4">
            <View className="flex-row items-center gap-3">
              <ServerCrash size={18} color={operator.data.online ? colors.quiet : colors.danger} />
              <View className="flex-1">
                <Text className="text-sm font-semibold text-ink">Operator online</Text>
                <Text className="text-xs text-quiet">Off: taps and reload credits fail, to test retries.</Text>
              </View>
              <Switch label="Operator online" value={operator.data.online} onValueChange={(online) => setOperator.mutate({ online })} />
            </View>
            <View className="flex-row items-center gap-3 border-t border-line/5 pt-3">
              <View className="flex-1">
                <Text className="text-sm font-semibold text-ink">Lose the next reply</Text>
                <Text className="text-xs text-quiet">The next credit lands but the answer is lost.</Text>
              </View>
              <Switch
                label="Lose the next reply"
                value={operator.data.loseNextReply}
                onValueChange={(loseNextReply) => setOperator.mutate({ online: operator.data!.online, loseNextReply })}
              />
            </View>
            <Text className="text-xs text-warning">This affects everyone using this server.</Text>
          </View>
        </View>
      )}

      <StationPicker
        visible={picking !== null}
        title={picking === 'from' ? 'Tap in at' : 'Tap out at'}
        stations={stations.data ?? []}
        onClose={() => setPicking(null)}
        onPick={(s) => {
          if (picking === 'from') setFrom(s);
          else setTo(s);
          setPicking(null);
        }}
      />
    </Screen>
  );
}
