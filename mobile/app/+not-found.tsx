import { router, Stack } from 'expo-router';
import { Screen } from '@/components/Screen';
import { EmptyState } from '@/components/States';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <Screen>
        <EmptyState message="This screen doesn't exist." action="Go home" onAction={() => router.replace('/')} />
      </Screen>
    </>
  );
}
