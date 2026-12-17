import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { api, describeError } from '@/api/client';
import { useNotifications } from '@/api/hooks';
import type { AppNotification } from '@/api/types';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { EmptyState, ErrorState, OfflineBar, Skeleton } from '@/components/States';
import { day, time } from '@/lib/format';

/** Where a notification leads, if anywhere. */
function target(n: AppNotification) {
  if (n.data?.tripId) return `/transactions/${n.data.tripId}` as const;
  if (n.data?.topupId) return `/reload/${n.data.topupId}` as const;
  return null;
}

export default function NotificationsScreen() {
  const qc = useQueryClient();
  const { data, error, isLoading, refetch, isRefetching } = useNotifications();
  const readAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <>
      {data?.savedAt && <OfflineBar savedAt={data.savedAt} />}
      <Screen edges={['top', 'bottom']} onRefresh={() => void refetch()} refreshing={isRefetching}>
        <Header
          title="Notifications"
          right={
            data?.unreadCount ? (
              <Pressable onPress={() => readAll.mutate()} accessibilityRole="button" hitSlop={8} className="min-h-[48px] justify-center px-2">
                <Text className="text-xs font-semibold text-reaBlue">Mark all read</Text>
              </Pressable>
            ) : undefined
          }
        />
        {isLoading && <Skeleton className="h-24 rounded-3xl" />}
        {error && !data && <ErrorState message={describeError(error)} onRetry={() => void refetch()} />}
        {data?.items.length === 0 && <EmptyState message="Nothing new" />}
        {data?.items.map((n) => {
          const to = target(n);
          return (
            <Pressable
              key={n.id}
              disabled={!to}
              onPress={() => to && router.push(to)}
              accessibilityRole={to ? 'button' : 'text'}
              accessibilityLabel={`${n.readAt ? '' : 'Unread. '}${n.title}. ${n.body}`}
              className="flex-row gap-3 rounded-3xl border border-line/5 bg-surface p-4 active:bg-surfaceHover"
            >
              <View className={`mt-1.5 h-2 w-2 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-reaOrange'}`} />
              <View className="flex-1 gap-1">
                <Text className="text-sm font-bold text-ink">{n.title}</Text>
                <Text className="text-sm text-quiet">{n.body}</Text>
                <Text className="text-xs text-quiet">
                  {day(n.createdAt)}, {time(n.createdAt)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </Screen>
    </>
  );
}
