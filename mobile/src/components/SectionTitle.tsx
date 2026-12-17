import { Pressable, Text, View } from 'react-native';

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View className="mb-3 flex-row items-center justify-between">
      <Text accessibilityRole="header" className="text-xs font-semibold uppercase tracking-wider text-quiet">
        {title}
      </Text>
      {action && onAction && (
        <Pressable onPress={onAction} accessibilityRole="link" hitSlop={12}>
          <Text className="text-xs font-semibold text-reaBlue">{action}</Text>
        </Pressable>
      )}
    </View>
  );
}
