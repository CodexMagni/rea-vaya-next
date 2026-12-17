import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Info } from 'lucide-react-native';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, describeError, fieldError } from '@/api/client';
import { useRefreshMoney } from '@/api/hooks';
import type { Card } from '@/api/types';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { haptic } from '@/lib/haptics';
import { usePalette } from '@/store/settings';
import { toast } from '@/store/toast';

const DEMO_REFERENCE = /^DEMO-CARD-\d{4}$/;
// Something that looks like a real bank or transport card number.
const LOOKS_REAL = /^[\d\s-]{12,25}$/;

export default function LinkCardScreen() {
  const colors = usePalette();
  const refresh = useRefreshMoney();
  const [reference, setReference] = useState('');
  const clean = reference.trim().toUpperCase();

  const local = LOOKS_REAL.test(reference.trim())
    ? "That looks like a real card number. Don't enter real cards here: use a DEMO-CARD reference."
    : clean && !DEMO_REFERENCE.test(clean)
      ? 'Use the format DEMO-CARD-0002'
      : undefined;

  const link = useMutation({
    mutationFn: () => api.post<Card>('/cards/link', { reference: clean }),
    onSuccess: (card) => {
      haptic.success();
      void refresh();
      toast.success('Card linked', `Card ending ${card.last4}, balance R${card.balance.amount}.`);
      router.replace(`/cards/${card.id}`);
    },
    onError: () => haptic.error(),
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Link a demo card" close />
      <View className="flex-row gap-3 rounded-2xl border border-reaBlue/30 bg-reaBlue/10 p-4">
        <Info size={18} color={colors.reaBlue} />
        <Text className="flex-1 text-xs text-ink">
          This demo only accepts made-up references like DEMO-CARD-0002 to DEMO-CARD-0009. Never enter a real card number, CVV or PIN.
        </Text>
      </View>
      <Field
        label="Card reference"
        value={reference}
        onChangeText={setReference}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="DEMO-CARD-0002"
        maxLength={25}
        error={local ?? fieldError(link.error, 'reference')}
      />
      {link.error && !fieldError(link.error, 'reference') && <Text className="text-sm text-danger">{describeError(link.error)}</Text>}
      <Button label="Link card" onPress={() => link.mutate()} loading={link.isPending} disabled={!clean || !!local} />
    </Screen>
  );
}
