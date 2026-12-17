import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { Pressable, Text, View } from 'react-native';
import { describeError } from '@/api/client';
import { useCards } from '@/api/hooks';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, OfflineBar, Skeleton } from '@/components/States';
import { StatusPill } from '@/components/StatusPill';
import { TransportCard } from '@/components/TransportCard';
import { usePalette } from '@/store/settings';

const STATUS = { ACTIVE: ['Active', 'success'], BLOCKED: ['Blocked', 'error'], LOST: ['Reported lost', 'error'] } as const;

export default function CardsScreen() {
  const colors = usePalette();
  const { data, error, isLoading, refetch, isRefetching } = useCards();

  return (
    <>
      {data?.savedAt && <OfflineBar savedAt={data.savedAt} />}
      <Screen onRefresh={() => void refetch()} refreshing={isRefetching}>
        <Header title="My cards" />
        {isLoading && <Skeleton className="h-48 rounded-3xl" />}
        {error && !data && <ErrorState message={describeError(error)} onRetry={() => void refetch()} />}
        {data?.items.length === 0 && <EmptyState message="No cards linked yet." />}

        {data?.items.map((card) => (
          <Pressable key={card.id} onPress={() => router.push(`/cards/${card.id}`)} accessibilityRole="button" accessibilityLabel={`Card ending ${card.last4}, details`} className="gap-3">
            <TransportCard card={card} onReload={data.savedAt ? undefined : () => router.push({ pathname: '/reload', params: { cardId: card.id } })} />
            <View className="flex-row items-center justify-between px-1">
              <Text className="text-xs font-medium text-quiet">Status</Text>
              <StatusPill label={STATUS[card.status][0]} tone={STATUS[card.status][1]} />
            </View>
          </Pressable>
        ))}

        <Button label="Link a demo card" tone="surface" icon={<Plus size={16} color={colors.reaBlue} />} onPress={() => router.push('/cards/link')} disabled={!!data?.savedAt} />
      </Screen>
    </>
  );
}
