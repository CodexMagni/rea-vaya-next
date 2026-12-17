import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Bus, Pencil, QrCode, ShieldAlert, Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { api, describeError } from '@/api/client';
import { useCard, useOperations, useRefreshMoney } from '@/api/hooks';
import type { Card } from '@/api/types';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { SectionTitle } from '@/components/SectionTitle';
import { EmptyState, ErrorState, Skeleton } from '@/components/States';
import { TransportCard } from '@/components/TransportCard';
import { day, time } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { usePalette } from '@/store/settings';
import { toast } from '@/store/toast';

export default function CardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = usePalette();
  const refresh = useRefreshMoney();
  const card = useCard(id);
  const ops = useOperations(id);
  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState('');

  const rename = useMutation({
    mutationFn: () => api.patch<Card>(`/cards/${id}`, { nickname: nickname.trim() || null }),
    onSuccess: () => {
      setEditing(false);
      void refresh();
    },
  });

  const reportLost = useMutation({
    mutationFn: () => api.post<Card>(`/cards/${id}/report-lost`),
    onSuccess: () => {
      haptic.warning();
      void refresh();
      toast.warning('Card blocked', 'It can no longer be used to tap in or reload.');
    },
    onError: (e) => toast.error(describeError(e)),
  });

  const confirmLost = () =>
    Alert.alert('Report this card lost?', 'It will be blocked for good. Its balance stays on the account.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Block card', style: 'destructive', onPress: () => reportLost.mutate() },
    ]);

  const c = card.data;

  return (
    <Screen onRefresh={() => void Promise.all([card.refetch(), ops.refetch()])} refreshing={card.isRefetching}>
      <Header title={c?.nickname ?? 'Card'} />
      {card.isLoading && <Skeleton className="h-48 rounded-3xl" />}
      {card.error && <ErrorState message={describeError(card.error)} onRetry={() => void card.refetch()} />}

      {c && (
        <>
          <TransportCard card={c} onReload={() => router.push({ pathname: '/reload', params: { cardId: c.id } })} />

          {editing ? (
            <View className="gap-3 rounded-3xl border border-line/5 bg-surface p-4">
              <Field label="Nickname" value={nickname} onChangeText={setNickname} maxLength={30} autoFocus placeholder="Work card" />
              <View className="flex-row gap-2">
                <Button label="Cancel" tone="surface" size="sm" className="flex-1" onPress={() => setEditing(false)} />
                <Button label="Save" size="sm" className="flex-1" loading={rename.isPending} onPress={() => rename.mutate()} />
              </View>
            </View>
          ) : (
            <View className="flex-row gap-2">
              <Button
                label="Rename"
                tone="surface"
                size="sm"
                className="flex-1"
                icon={<Pencil size={14} color={colors.reaBlue} />}
                onPress={() => {
                  setNickname(c.nickname ?? '');
                  setEditing(true);
                }}
              />
              <Button
                label="Card QR"
                tone="surface"
                size="sm"
                className="flex-1"
                icon={<QrCode size={14} color={colors.reaBlue} />}
                onPress={() => router.push({ pathname: '/card-qr', params: { cardId: c.id } })}
              />
            </View>
          )}

          <View>
            <SectionTitle title="Recent activity" />
            {ops.isLoading && <Skeleton className="h-40" />}
            {ops.data?.items.length === 0 && <EmptyState message="No taps or reloads on this card yet." />}
            <View className="overflow-hidden rounded-3xl border border-line/5 bg-surface">
              {ops.data?.items.map((op, i) => {
                const reload = op.type === 'RELOAD';
                const label = reload ? 'Reload' : op.type === 'TAP_IN' ? `Tap in · ${op.station}` : `Tap out · ${op.station}`;
                return (
                  <Pressable
                    key={op.id}
                    onPress={() => router.push(reload ? `/reload/${op.topupId}` : `/transactions/${op.tripId}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}, ${day(op.at)} ${time(op.at)}${op.amount ? `, R${op.amount.amount}` : ''}`}
                    className={`flex-row items-center gap-3 p-4 active:bg-surfaceHover ${i ? 'border-t border-line/5' : ''}`}
                  >
                    {reload ? <Wallet size={18} color={colors.reaOrange} /> : <Bus size={18} color={colors.reaBlue} />}
                    <View className="flex-1">
                      <Text className="text-sm font-semibold text-ink" numberOfLines={1}>
                        {label}
                      </Text>
                      <Text className="text-xs text-quiet">
                        {day(op.at, true)}, {time(op.at)}
                        {reload && op.status !== 'COMPLETED' ? ` · ${op.status === 'REFUNDED' ? 'Refunded' : 'Pending'}` : ''}
                      </Text>
                    </View>
                    {op.amount && (
                      <Text className={`text-sm font-bold ${reload ? 'text-success' : 'text-ink'}`}>
                        {reload ? '+' : ''}R{op.amount.amount.replace('-', '')}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          {c.status === 'ACTIVE' && (
            <Button label="Report lost or stolen" tone="danger" icon={<ShieldAlert size={16} color={colors.danger} />} loading={reportLost.isPending} onPress={confirmLost} />
          )}
        </>
      )}
    </Screen>
  );
}
