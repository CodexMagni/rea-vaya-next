import { Search, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Station } from '@/api/types';
import { usePalette } from '@/store/settings';

interface Props {
  visible: boolean;
  title: string;
  stations: Station[];
  onPick: (station: Station) => void;
  onClose: () => void;
}

export function StationPicker({ visible, title, stations, onPick, onClose }: Props) {
  const palette = usePalette();
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? stations.filter((s) => s.name.toLowerCase().includes(q)) : stations;
  }, [query, stations]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView className="flex-1 bg-bgDeep">
        <View className="flex-row items-center justify-between px-5 py-2">
          <Text accessibilityRole="header" className="text-xl font-bold text-ink">
            {title}
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" className="h-12 w-12 items-center justify-center rounded-2xl bg-surface">
            <X size={20} color={palette.ink} />
          </Pressable>
        </View>
        <View className="mx-5 mb-3 flex-row items-center gap-2 rounded-2xl border border-line/15 bg-surface px-4">
          <Search size={16} color={palette.quiet} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search stations"
            placeholderTextColor={palette.quiet}
            autoFocus
            accessibilityLabel="Search stations"
            className="min-h-[48px] flex-1 text-sm text-ink"
          />
        </View>
        <FlatList
          data={results}
          keyExtractor={(s) => s.id}
          contentContainerClassName="px-5 pb-10"
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text className="py-6 text-center text-sm text-quiet">No station matches “{query}”.</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onPick(item);
                setQuery('');
              }}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, routes ${item.routes.join(', ')}`}
              className="min-h-[52px] flex-row items-center justify-between border-b border-line/5 py-3"
            >
              <Text className="flex-1 text-sm font-semibold text-ink">{item.name}</Text>
              <Text className="text-xs font-medium text-quiet">{item.routes.join(' · ')}</Text>
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}
