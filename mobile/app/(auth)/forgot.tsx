import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, describeError } from '@/api/client';
import { AuthScreen } from '@/components/AuthScreen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { useAuth } from '@/store/auth';

export default function ForgotScreen() {
  const [email, setEmail] = useState('');
  const send = useMutation({
    mutationFn: () => api.post('/auth/forgot-password', { email: email.trim() }, { auth: false }),
    // Same answer whether or not the account exists.
    onSuccess: () => {
      useAuth.setState({ pendingEmail: email.trim() });
      router.push('/reset');
    },
  });

  return (
    <AuthScreen title="Reset your password" subtitle="If there's an account for this email, we'll send it a 6-digit code.">
      <View className="gap-4">
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
        {send.error && <Text className="text-sm text-danger">{describeError(send.error)}</Text>}
        <Button label="Send code" onPress={() => send.mutate()} loading={send.isPending} disabled={!email.includes('@')} />
      </View>
    </AuthScreen>
  );
}
