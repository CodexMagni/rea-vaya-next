import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';
import { api, describeError } from '@/api/client';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { toast } from '@/store/toast';

export default function SupportScreen() {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const send = useMutation({
    mutationFn: () => api.post('/support-tickets', { subject: subject.trim(), body: body.trim() }),
    onSuccess: () => {
      toast.success('Message sent', "We'll reply by email.");
      router.back();
    },
  });

  return (
    <Screen edges={['top', 'bottom']}>
      <Header title="Contact us" />
      <Text className="text-sm text-quiet">Questions about the demo, a bug, or an idea. Please don&apos;t include card numbers or passwords.</Text>
      <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={100} />
      <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={2000} textAlignVertical="top" style={{ minHeight: 140, paddingTop: 12 }} />
      {send.error && <Text className="text-sm text-danger">{describeError(send.error)}</Text>}
      <Button label="Send" loading={send.isPending} disabled={subject.trim().length < 3 || body.trim().length < 10} onPress={() => send.mutate()} />
    </Screen>
  );
}
