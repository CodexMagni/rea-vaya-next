import { View } from 'react-native';
import { Map, MapMarker, MapRoute } from '@/components/ui/mapcn';
import type { Bounds } from '@/lib/mapcn/types';
import { usePalette } from '@/store/settings';

/** Fits [lng, lat] points with a little room around them. */
export function boundsOf(path: [number, number][]): Bounds {
  const lngs = path.map((p) => p[0]);
  const lats = path.map((p) => p[1]);
  const pad = 0.01;
  return [Math.min(...lngs) - pad, Math.min(...lats) - pad, Math.max(...lngs) + pad, Math.max(...lats) + pad];
}

/** A small still map of one journey, for receipts. */
export function JourneyMap({ path, label }: { path: [number, number][]; label: string }) {
  const colors = usePalette();
  if (path.length < 2) return null;
  return (
    <View className="h-48 overflow-hidden rounded-3xl border border-line/5" accessible accessibilityLabel={label}>
      <Map
        provider="custom"
        colorScheme={colors.scheme}
        style={{ light: colors.mapStyle, dark: colors.mapStyle }}
        bounds={boundsOf(path)}
        padding={{ top: 24, right: 24, bottom: 24, left: 24 }}
        interactive={false}
        attribution={{ position: 'bottom-left' }}
        className="flex-1"
      >
        <MapRoute coordinates={path} color={colors.reaBlue} width={5} opacity={0.95} />
        <MapMarker coordinate={path[0]}>
          <View className="h-4 w-4 rounded-full border-2 border-white bg-reaBlue" />
        </MapMarker>
        <MapMarker coordinate={path[path.length - 1]}>
          <View className="h-4 w-4 rounded-full border-2 border-white bg-reaOrange" />
        </MapMarker>
      </Map>
    </View>
  );
}
