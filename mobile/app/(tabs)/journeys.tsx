import { ArrowUpDown } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { describeError } from '@/api/client';
import { usePlan } from '@/api/hooks';
import type { JourneyOption, Station } from '@/api/types';
import { useRoutes, useStations } from '@/api/network';
import { Map, MapControls, MapMarker, MapRoute } from '@/components/ui/mapcn';
import { StationPicker } from '@/components/StationPicker';
import { periodPill } from '@/components/StatusPill';
import { ErrorState, Skeleton } from '@/components/States';
import { cn } from '@/lib/utils';
import { usePalette } from '@/store/settings';

// Johannesburg CBD to Soweto.
const DEFAULT_VIEW = { center: [27.96, -26.23] as [number, number], zoom: 10.6 };

const LABELS: Record<JourneyOption['label'], string> = { FASTEST: 'Fastest', FEWEST_CHANGES: 'Fewest changes', LOWEST_FARE: 'Lowest fare' };

export default function MapScreen() {
  const colors = usePalette();
  const stations = useStations();
  const { routes, error: routesError, refetch } = useRoutes();
  const [from, setFrom] = useState<Station | null>(null);
  const [to, setTo] = useState<Station | null>(null);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);

  const plan = usePlan(from?.id, to?.id);
  const [choice, setChoice] = useState(0);
  const options = useMemo(() => plan.data?.options ?? [], [plan.data]);
  const chosen = options[Math.min(choice, options.length - 1)];
  const error = stations.error ?? routesError;

  return (
    <View className="flex-1 bg-bgDeep">
      <Map
        provider="custom"
        colorScheme={colors.scheme}
        style={{ light: colors.mapStyle, dark: colors.mapStyle }}
        defaultViewport={DEFAULT_VIEW}
        attribution={{ position: 'bottom-left' }}
        className="flex-1"
      >
        {routes.map((r) =>
          r.geometry ? (
            <MapRoute
              key={r.code}
              coordinates={r.geometry.coordinates}
              color={r.kind === 'TRUNK' ? colors.reaBlue : colors.reaOrange}
              dashArray={r.kind === 'TRUNK' ? undefined : [2, 2]}
              width={4}
              opacity={chosen ? 0.35 : 0.9}
            />
          ) : null,
        )}
        {chosen && <MapRoute coordinates={chosen.path} color={colors.reaOrange} width={6} opacity={1} />}
        {(stations.data ?? []).map((s) => {
          const selected = s.id === from?.id || s.id === to?.id;
          return (
            <MapMarker key={s.id} coordinate={[s.lng, s.lat]} onPress={() => {
              setChoice(0);
              if (from) setTo(s);
              else setFrom(s);
            }}>
              <View
                accessibilityLabel={s.name}
                className={selected ? 'h-4 w-4 rounded-full border-2 border-white bg-reaOrange' : 'h-3 w-3 rounded-full border-2 border-reaBlue bg-white'}
              />
            </MapMarker>
          );
        })}
        {/* Location is asked for only when someone taps locate; the map keeps working if they refuse. */}
        <MapControls position="top-right" showZoom showLocate />
      </Map>

      <SafeAreaView edges={['top']} className="absolute left-0 right-0 top-0" pointerEvents="box-none">
        <View className="mx-5 mt-2 self-start rounded-2xl bg-bgDeep/90 px-4 py-2">
          <Text accessibilityRole="header" className="text-lg font-bold text-ink">
            Routes & map
          </Text>
        </View>
      </SafeAreaView>

      {/* Planner panel */}
      <View className="gap-3 rounded-t-3xl border-t border-line/5 bg-surface px-5 pb-28 pt-4">
        <Text className="text-xs text-quiet">© OpenStreetMap contributors · Map style OpenFreeMap © OpenMapTiles</Text>

        {error ? (
          <ErrorState message={describeError(error)} onRetry={() => { stations.refetch(); refetch(); }} />
        ) : stations.isLoading ? (
          <View className="gap-2">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </View>
        ) : (
          <>
            <View className="flex-row items-center gap-3">
              <View className="flex-1 gap-2">
                <StationField dot="bg-reaBlue" label="From" value={from?.name} onPress={() => setPicking('from')} />
                <StationField dot="bg-reaOrange" label="To" value={to?.name} onPress={() => setPicking('to')} />
              </View>
              <Pressable
                onPress={() => {
                  setFrom(to);
                  setTo(from);
                }}
                accessibilityRole="button"
                accessibilityLabel="Swap from and to"
                className="h-12 w-12 items-center justify-center rounded-2xl bg-surfaceHover"
              >
                <ArrowUpDown size={18} color={colors.reaBlue} />
              </Pressable>
            </View>

            {from && to && from.id === to.id && <Text className="text-xs text-warning">Pick a different destination.</Text>}
            {plan.isFetching && <Skeleton className="h-16" />}
            {plan.error && <Text className="text-xs text-warning">{describeError(plan.error)}</Text>}
            {options.length > 0 && (
              <View className="gap-2">
                <View className="flex-row gap-2" accessibilityRole="radiogroup">
                  {options.map((o, i) => (
                    <Pressable
                      key={o.label}
                      onPress={() => setChoice(i)}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: o === chosen }}
                      className={cn('min-h-[40px] flex-1 justify-center rounded-xl px-2', o === chosen ? 'bg-reaBlueDark' : 'bg-surfaceHover')}
                    >
                      <Text numberOfLines={1} className={cn('text-center text-xs font-bold', o === chosen ? 'text-white' : 'text-ink')}>
                        {LABELS[o.label]}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {chosen && (
                  <View className="gap-1.5 rounded-2xl bg-bgDeep p-3" accessible accessibilityLabel={`${chosen.legs.map((l) => `Route ${l.route} from ${l.from.name} to ${l.to.name}`).join(', then ')}. About ${chosen.estimatedMinutes} minutes, R${chosen.fare.amount}.`}>
                    <View className="flex-row items-center justify-between">
                      <Text className="text-xs font-bold uppercase tracking-wider text-reaBlue">{chosen.legs.map((l) => l.route).join(' → ')}</Text>
                      <Text className="text-sm font-bold text-ink">
                        R{chosen.fare.amount} <Text className="text-xs font-normal text-quiet">est.</Text>
                      </Text>
                    </View>
                    {chosen.legs.map((l, i) => (
                      <Text key={i} className="text-xs text-quiet">
                        {l.route}: {l.from.name} → {l.to.name} · {l.stops} {l.stops === 1 ? 'stop' : 'stops'}
                      </Text>
                    ))}
                    <View className="flex-row items-center gap-2">
                      <Text className="text-xs text-quiet">
                        {chosen.distanceKm.toFixed(1)} km · about {chosen.estimatedMinutes} min est. · {chosen.changes === 0 ? 'no changes' : `${chosen.changes} change${chosen.changes > 1 ? 's' : ''}`}
                      </Text>
                      {periodPill(chosen.fare.period)}
                    </View>
                  </View>
                )}
              </View>
            )}
          </>
        )}
      </View>

      <StationPicker
        visible={picking !== null}
        title={picking === 'from' ? 'From' : 'To'}
        stations={stations.data ?? []}
        onClose={() => setPicking(null)}
        onPick={(s) => {
          setChoice(0);
          if (picking === 'from') setFrom(s);
          else setTo(s);
          setPicking(null);
        }}
      />
    </View>
  );
}

function StationField({ dot, label, value, onPress }: { dot: string; label: string; value?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'choose a station'}`}
      className="min-h-[48px] flex-row items-center gap-3 rounded-xl border border-line/15 bg-bgDeep px-3"
    >
      <View className={`h-2.5 w-2.5 rounded-full ${dot}`} />
      <Text className={value ? 'text-sm font-medium text-ink' : 'text-sm text-quiet'}>{value ?? `${label} station`}</Text>
    </Pressable>
  );
}
