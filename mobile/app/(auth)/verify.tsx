import { useMutation } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { api, describeError } from '@/api/client';
import { AuthScreen } from '@/components/AuthScreen';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { deviceName } from '@/lib/device';
import { saveSession, useAuth, type Tokens } from '@/store/auth';
import { toast } from '@/store/toast';

const RESEND_AFTER_S = 60;

export default function VerifyScreen() {
  const email = useAuth((s) => s.pendingEmail);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(RESEND_AFTER_S);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const verify = useMutation({
    mutationFn: () => api.post<Tokens>('/auth/verify-otp', { email, code, deviceName: deviceName() }, { auth: false }),
    onSuccess: saveSession,
  });

  const resend = useMutation({
    mutationFn: () => api.post('/auth/resend-otp', { email, purpose: 'VERIFY_EMAIL' }, { auth: false }),
    onSuccess: () => {
      setWait(RESEND_AFTER_S);
      toast.info('New code sent', 'Check your inbox. Older codes stop working.');
    },
    onError: (e) => toast.error(describeError(e)),
  });

  if (!email) return <Redirect href="/sign-in" />;

  return (
    <AuthScreen title="Enter your code" subtitle={`We sent a 6-digit code to ${email}. It works for 10 minutes.`}>
      <View className="gap-4">
        <Field
          label="Code"
          value={code}
          onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          autoFocus
        />
        {verify.error && (
          <Text className="text-sm text-danger" accessibilityRole="alert">
            {describeError(verify.error)}
          </Text>
        )}
        <Button label="Confirm" onPress={() => verify.mutate()} loading={verify.isPending} disabled={code.length !== 6} />
        <Button
          tone="surface"
          label={wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
          disabled={wait > 0}
          loading={resend.isPending}
          onPress={() => resend.mutate()}
        />
        <Text className="text-xs text-quiet">Running the demo locally? The code is printed in the API&apos;s console.</Text>
      </View>
    </AuthScreen>
  );
}
