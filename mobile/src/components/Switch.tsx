import { Switch as RNSwitch } from 'react-native';
import { usePalette } from '@/store/settings';

export function Switch({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  const palette = usePalette();
  return (
    <RNSwitch
      value={value}
      onValueChange={onValueChange}
      accessibilityLabel={label}
      trackColor={{ false: palette.scheme === 'dark' ? '#3F3F46' : '#D4D4D8', true: palette.reaBlueDark }}
      thumbColor="#FFFFFF"
    />
  );
}
