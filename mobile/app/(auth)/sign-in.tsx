import { useMutation } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { ApiError, api, describeError } from '@/api/client';
import { AuthScreen } from '@/components/AuthScreen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { deviceName } from '@/lib/device';
import { saveSession, useAuth, type Tokens } from '@/store/auth';

export default function SignInScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const signIn = useMutation({
    mutationFn: () => api.post<Tokens>('/auth/login', { email: email.trim(), password, deviceName: deviceName() }, { auth: false }),
    onSuccess: saveSession,
    onError: (e) => {
      // Not confirmed yet: the server has sent a new code.
      if (e instanceof ApiError && e.code === 'EMAIL_NOT_CONFIRMED') {
        useAuth.setState({ pendingEmail: email.trim() });
        router.push('/verify');
      }
    },
  });

  const ready = email.trim().length > 3 && password.length > 0;

  return (
    <AuthScreen title="Sign in" subtitle="Check your balance, reload and see your trips." back={false}>
      <View className="gap-4">
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        <Field label="Password" value={password} onChangeText={setPassword} secret autoComplete="current-password" textContentType="password" onSubmitEditing={() => ready && signIn.mutate()} />
        {signIn.error && !(signIn.error instanceof ApiError && signIn.error.code === 'EMAIL_NOT_CONFIRMED') && (
          <Text className="text-sm text-danger" accessibilityRole="alert">
            {describeError(signIn.error)}
          </Text>
        )}
        <Button label="Sign in" onPress={() => signIn.mutate()} loading={signIn.isPending} disabled={!ready} />
        <Link href="/forgot" className="self-center py-3 text-sm font-semibold text-reaBlue">
          Forgot your password?
        </Link>
      </View>
      <View className="flex-row justify-center gap-1">
        <Text className="text-sm text-quiet">New here?</Text>
        <Link href="/register" className="text-sm font-semibold text-reaBlue">
          Create an account
        </Link>
      </View>
    </AuthScreen>
  );
}
