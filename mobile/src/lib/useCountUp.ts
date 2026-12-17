import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Counts from the last value to the new one over 600 ms, so a reload is easy to
 * notice. Jumps straight there when the phone asks for reduced motion.
 */
export function useCountUp(cents: number, duration = 600): number {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(cents);
  const from = useRef(cents);

  useEffect(() => {
    const start = from.current;
    from.current = cents;
    if (reduced || start === cents) {
      setShown(cents);
      return;
    }
    const began = Date.now();
    let frame = 0;
    const step = () => {
      const t = Math.min(1, (Date.now() - began) / duration);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(start + (cents - start) * eased));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [cents, duration, reduced]);

  return shown;
}
