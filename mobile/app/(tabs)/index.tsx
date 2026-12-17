import { router } from 'expo-router';
import { Bell, Bus, CircleCheck, CreditCard, Map as MapIcon, QrCode, TriangleAlert, Wallet } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { describeError } from '@/api/client';
import { useDashboard } from '@/api/hooks';
import { EmptyState, ErrorState, OfflineBar, Skeleton } from '@/components/States';
import { IconTile } from '@/components/IconTile';
import { Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/SectionTitle';
import { TransportCard } from '@/components/TransportCard';
import { day, greeting, time } from '@/lib/format';
import { usePalette } from '@/store/settings';

export default function HomeScreen() {
  const colors = usePalette();
  const { data, error, isLoading, refetch, isRefetching } = useDashboard();
  const card = data?.cards.find((c) => c.status === 'ACTIVE') ?? data?.cards[0];
  const latest = data?.latestTrip;
  const firstName = data?.displayName.split(' ')[0];

  return (
    <>
      {data?.savedAt && <OfflineBar savedAt={data.savedAt} />}
      <Screen onRefresh={() => void refetch()} refreshing={isRefetching}>
        {/* 1. Greeting, app name, bell */}
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="text-xs font-medium text-quiet">
              {greeting()}
              {firstName ? `, ${firstName}` : ','}
            </Text>
            <Text accessibilityRole="header" className="text-lg font-bold tracking-tight text-ink">
              Rea Vaya <Text className="text-accentText">Next</Text>
            </Text>
          </View>
          <Pressable
            onPress={() => router.push('/notifications')}
            accessibilityRole="button"
            accessibilityLabel={data?.unreadCount ? `Notifications, ${data.unreadCount} unread` : 'Notifications'}
            className="h-12 w-12 items-center justify-center rounded-2xl bg-surface active:bg-surfaceHover"
          >
            <Bell size={20} color={colors.ink} />
            {!!data?.unreadCount && <View className="absolute right-3 top-3 h-2 w-2 rounded-full bg-reaOrange" />}
          </Pressable>
        </View>

        {isLoading && (
          <>
            <Skeleton className="h-48 rounded-3xl" />
            <Skeleton className="h-20" />
            <Skeleton className="h-36 rounded-3xl" />
          </>
        )}
        {error && !data && <ErrorState message={describeError(error)} onRetry={() => void refetch()} />}

        {data && (
          <>
            {/* 2. Transport card */}
            {card ? (
              <Pressable onPress={() => router.push(`/cards/${card.id}`)} accessibilityRole="button" accessibilityLabel="Card details">
                <TransportCard card={card} onReload={data.savedAt ? undefined : () => router.push({ pathname: '/reload', params: { cardId: card.id } })} />
              </Pressable>
            ) : (
              <EmptyState message="Link a demo transport card to see its balance and trips." action="Link a card" onAction={() => router.push('/cards/link')} />
            )}

            {/* A reload still on its way */}
            {data.pendingTopups.map((t) => (
              <Pressable
                key={t.id}
                onPress={() => router.push(`/reload/${t.id}`)}
                accessibilityRole="button"
                className="flex-row items-center gap-3 rounded-2xl border border-reaBlue/30 bg-reaBlue/10 p-4"
              >
                <Wallet size={18} color={colors.reaBlue} />
                <Text className="flex-1 text-sm font-semibold text-ink">
                  {t.status === 'AWAITING_PAYMENT' ? 'A reload is waiting for payment' : 'Paid. Adding the money to your card'}
                </Text>
                <Text className="text-xs font-bold text-reaBlue">View</Text>
              </Pressable>
            ))}

            {/* 3. Below the R30 minimum */}
            {card && !card.canTravel && card.status === 'ACTIVE' && (
              <View className="flex-row items-start gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-4" accessibilityRole="alert">
                <TriangleAlert size={18} color={colors.warning} />
                <View className="flex-1">
                  <Text className="text-sm font-bold text-warning">Reload to travel</Text>
                  <Text className="text-xs text-quiet">You need at least R{data.minimumToTravel.amount} to tap in.</Text>
                </View>
              </View>
            )}

            {/* 4. Quick actions */}
            <View>
              <SectionTitle title="Quick actions" />
              <View className="flex-row gap-2">
                <IconTile label="Reload" onPress={() => router.push('/reload')} icon={<Wallet size={20} color={colors.reaBlue} />} />
                <IconTile label="My Cards" onPress={() => router.push('/cards')} icon={<CreditCard size={20} color={colors.ink} />} />
                <IconTile label="Simulate" onPress={() => router.push('/simulator')} icon={<Bus size={20} color={colors.ink} />} />
                <IconTile label="Routes" onPress={() => router.push('/journeys')} icon={<MapIcon size={20} color={colors.ink} />} />
                <IconTile
                  label="Card QR"
                  accent
                  onPress={() => (card ? router.push({ pathname: '/card-qr', params: { cardId: card.id } }) : router.push('/cards/link'))}
                  icon={<QrCode size={20} color={colors.reaOrange} />}
                />
              </View>
            </View>

            {/* 5. Most recent trip */}
            <View>
              <SectionTitle title="Recent trip" action={latest ? 'View all' : undefined} onAction={() => router.push('/history')} />
              {!latest ? (
                <EmptyState message="No trips yet. Try the tap simulator to make one." action="Open simulator" onAction={() => router.push('/simulator')} />
              ) : (
                <Pressable
                  onPress={() => router.push(`/transactions/${latest.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Last trip: ${latest.from.name} to ${latest.to?.name ?? 'no tap-out yet'}${latest.fare ? `, R${latest.fare.amount}` : ''}. Open receipt.`}
                  className="rounded-3xl border border-line/5 bg-surface p-4 active:bg-surfaceHover"
                >
                  <View className="mb-3 flex-row items-start justify-between">
                    <View className="flex-row items-center gap-2">
                      <View className="h-8 w-8 items-center justify-center rounded-xl bg-success/15">
                        {latest.status === 'IN_PROGRESS' ? <Bus size={16} color={colors.reaBlue} /> : <CircleCheck size={16} color={colors.success} />}
                      </View>
                      <View>
                        <Text className="text-sm font-bold text-ink">
                          {latest.status === 'IN_PROGRESS' ? 'On the bus' : latest.status === 'MISSING_TAP_OUT' ? 'No tap-out recorded' : 'Completed trip'}
                        </Text>
                        <Text className="text-xs font-medium text-quiet">
                          {day(latest.startedAt, true)} · {time(latest.startedAt)}
                          {latest.endedAt ? ` – ${time(latest.endedAt)}` : ''}
                        </Text>
                      </View>
                    </View>
                    {latest.fare && <Text className="text-sm font-bold text-accentText">-R{latest.fare.amount}</Text>}
                  </View>
                  <View className="ml-3 gap-3 border-l-2 border-dashed border-line/20 pl-4">
                    <View>
                      <View className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-reaBlue" />
                      <Text className="text-sm font-semibold text-ink">{latest.from.name}</Text>
                      <Text className="text-xs text-quiet">Tap in · {time(latest.startedAt)}</Text>
                    </View>
                    <View>
                      <View className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-reaOrange" />
                      <Text className="text-sm font-semibold text-ink">{latest.to?.name ?? 'Not yet'}</Text>
                      {latest.endedAt && (
                        <Text className="text-xs text-quiet">
                          Tap out · {time(latest.endedAt)} ({latest.farePeriod === 'PEAK' ? 'peak fare' : 'off-peak fare'})
                        </Text>
                      )}
                    </View>
                  </View>
                </Pressable>
              )}
            </View>

            {/* 6. Service alert, only when there is one */}
            {data.alert && (
              <View className="gap-1 rounded-2xl border border-warning/30 bg-warning/10 p-4" accessibilityRole="alert">
                <Text className="text-sm font-bold text-warning">{data.alert.title}</Text>
                <Text className="text-xs text-quiet">{data.alert.body}</Text>
              </View>
            )}
          </>
        )}
      </Screen>
    </>
  );
}
