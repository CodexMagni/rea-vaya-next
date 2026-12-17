import { create } from 'zustand';

export type ToastTone = 'success' | 'warning' | 'error' | 'info';

interface ToastState {
  toast: { id: number; tone: ToastTone; title: string; message?: string } | null;
  show: (tone: ToastTone, title: string, message?: string) => void;
  hide: () => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useToast = create<ToastState>((set) => ({
  toast: null,
  show: (tone, title, message) => {
    clearTimeout(timer);
    set({ toast: { id: Date.now(), tone, title, message } });
    timer = setTimeout(() => set({ toast: null }), 3400);
  },
  hide: () => set({ toast: null }),
}));

export const toast = {
  success: (title: string, message?: string) => useToast.getState().show('success', title, message),
  warning: (title: string, message?: string) => useToast.getState().show('warning', title, message),
  error: (title: string, message?: string) => useToast.getState().show('error', title, message),
  info: (title: string, message?: string) => useToast.getState().show('info', title, message),
};
