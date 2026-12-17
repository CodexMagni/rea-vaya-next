import { useMutation } from '@tanstack/react-query';
import { Alert, Text, View } from 'react-native';
import { api, describeError } from '@/api/client';
import { Button } from '@/components/Button';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { forgetSession } from '@/store/auth';
import { toast } from '@/store/toast';

const KEPT = [
  ['What we keep', 'Your name, email, linked demo cards, simulated trips and reloads, and notifications.'],
  ['What we never ask for', 'Real card numbers, CVVs, PINs, bank logins or ID numbers. Payments are simulated.'],
  ['On this phone', 'A copy of your last balance and trips for offline use, your settings, and a sign-in token in secure storage. Logging out removes them.'],
  ['Location', "Only when you tap the locate button on the map, and it isn't sent to us."],
  ['Deleting your account', 'Removes your name, email, sessions and notifications, and blocks your cards. Trip and payment records stay, without your name, so the books still balance.'],
] as const;

export default function PrivacyScreen() {
  const remove = useMutation({
    mutationFn: () => api.delete('/users/me'),
    onSuccess: async () => {
      await forgetSession();
      toast.success('Account deleted', 'Your personal details were removed.');
    },
    onError: (e) => toast.error(describeError(e)),
  });

  const confirm = () =>
    Alert.alert('Delete your account?', "This can't be undone. Your cards will be blocked.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
    ]);

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Privacy and your data" />
      <View className="rounded-3xl border border-line/5 bg-surface px-4 py-2">
        {KEPT.map(([title, body], i) => (
          <View key={title} className={`gap-1 py-3 ${i ? 'border-t border-line/5' : ''}`}>
            <Text className="text-sm font-bold text-ink">{title}</Text>
            <Text className="text-sm text-quiet">{body}</Text>
          </View>
        ))}
      </View>
      <Button label="Delete my account" tone="danger" loading={remove.isPending} onPress={confirm} />
    </Screen>
  );
}
