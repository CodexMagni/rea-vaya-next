import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { api, describeError, fieldError } from '@/api/client';
import { AuthScreen } from '@/components/AuthScreen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { useAuth } from '@/store/auth';

const MIN_PASSWORD = 10;

export default function RegisterScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const register = useMutation({
    mutationFn: () => api.post('/auth/register', { displayName: name.trim(), email: email.trim(), password }, { auth: false }),
    // The answer is the same whether or not the email is already in use.
    onSuccess: () => {
      useAuth.setState({ pendingEmail: email.trim() });
      router.push('/verify');
    },
  });

  const shortPassword = password.length > 0 && password.length < MIN_PASSWORD;
  const ready = name.trim() && email.includes('@') && password.length >= MIN_PASSWORD;

  return (
    <AuthScreen title="Create an account" subtitle="Use any email you can read. We'll send a 6-digit code to confirm it.">
      <View className="gap-4">
        <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" maxLength={60} error={fieldError(register.error, 'displayName')} />
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" error={fieldError(register.error, 'email')} />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secret
          autoComplete="new-password"
          error={shortPassword ? `At least ${MIN_PASSWORD} characters` : fieldError(register.error, 'password')}
          hint={`At least ${MIN_PASSWORD} characters. A short sentence works well.`}
        />
        {register.error && !Object.keys((register.error as { fields?: object }).fields ?? {}).length && (
          <Text className="text-sm text-danger" accessibilityRole="alert">
            {describeError(register.error)}
          </Text>
        )}
        <Button label="Create account" onPress={() => register.mutate()} loading={register.isPending} disabled={!ready} />
      </View>
    </AuthScreen>
  );
}
