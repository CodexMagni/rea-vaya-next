import { useMutation } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, describeError, fieldError } from '@/api/client';
import { AuthScreen } from '@/components/AuthScreen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { useAuth } from '@/store/auth';
import { toast } from '@/store/toast';

export default function ResetScreen() {
  const email = useAuth((s) => s.pendingEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const reset = useMutation({
    mutationFn: () => api.post('/auth/reset-password', { email, code, newPassword: password }, { auth: false }),
    onSuccess: () => {
      toast.success('Password changed', 'Sign in with your new password. Other phones were signed out.');
      router.dismissTo('/sign-in');
    },
  });

  if (!email) return <Redirect href="/forgot" />;

  return (
    <AuthScreen title="Choose a new password" subtitle={`Enter the code sent to ${email}.`}>
      <View className="gap-4">
        <Field label="Code" value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} />
        <Field label="New password" value={password} onChangeText={setPassword} secret autoComplete="new-password" hint="At least 10 characters." error={fieldError(reset.error, 'newPassword')} />
        {reset.error && !fieldError(reset.error, 'newPassword') && <Text className="text-sm text-danger">{describeError(reset.error)}</Text>}
        <Button label="Change password" onPress={() => reset.mutate()} loading={reset.isPending} disabled={code.length !== 6 || password.length < 10} />
      </View>
    </AuthScreen>
  );
}
