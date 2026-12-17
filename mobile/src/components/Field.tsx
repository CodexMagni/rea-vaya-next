import { useState } from 'react';
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { cn } from '@/lib/utils';
import { usePalette } from '@/store/settings';

interface Props extends TextInputProps {
  label: string;
  error?: string;
  hint?: string;
  secret?: boolean;
}

/** A labelled input with its error underneath, read out with the field. */
export function Field({ label, error, hint, secret, className, ...props }: Props) {
  const palette = usePalette();
  const [hidden, setHidden] = useState(true);
  return (
    <View className={cn('gap-1.5', className)}>
      <Text className="text-xs font-semibold text-quiet">{label}</Text>
      <View className={cn('flex-row items-center rounded-2xl border bg-surface px-4', error ? 'border-danger' : 'border-line/15')}>
        <TextInput
          placeholderTextColor={palette.quiet}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          secureTextEntry={secret && hidden}
          className="min-h-[52px] flex-1 text-sm text-ink"
          {...props}
        />
        {secret && (
          <Pressable onPress={() => setHidden((v) => !v)} accessibilityRole="button" accessibilityLabel={hidden ? 'Show password' : 'Hide password'} hitSlop={12} className="h-12 w-10 items-center justify-center">
            {hidden ? <Eye size={18} color={palette.quiet} /> : <EyeOff size={18} color={palette.quiet} />}
          </Pressable>
        )}
      </View>
      {(error || hint) && <Text className={cn('text-xs', error ? 'text-danger' : 'text-quiet')}>{error ?? hint}</Text>}
    </View>
  );
}
