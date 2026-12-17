import { Text, type TextProps } from 'react-native';
import { cn } from '@/lib/utils';

type Variant = 'balance' | 'title' | 'homeTitle' | 'heading' | 'body' | 'label' | 'mono';

// Sizes from docs/DESIGN.md, "Type". Nothing below 12, and text follows the
// phone's font size setting (allowFontScaling stays on).
const VARIANTS: Record<Variant, string> = {
  balance: 'text-[30px] font-extrabold text-ink',
  title: 'text-xl font-bold text-ink',
  homeTitle: 'text-lg font-bold text-ink',
  heading: 'text-sm font-bold text-ink',
  body: 'text-sm font-sans text-ink',
  label: 'text-xs font-medium text-quiet',
  mono: 'text-sm font-semibold tracking-[3px] text-ink',
};

export function AppText({ variant = 'body', className, ...props }: TextProps & { variant?: Variant; className?: string }) {
  return <Text {...props} className={cn(VARIANTS[variant], className)} />;
}
