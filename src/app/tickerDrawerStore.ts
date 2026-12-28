import { create } from 'zustand';

interface TickerDrawerState {
  symbol: string | null;
  open: (symbol: string) => void;
  close: () => void;
}

export const useTickerDrawer = create<TickerDrawerState>((set) => ({
  symbol: null,
  open: (symbol) => set({ symbol: symbol.toUpperCase() }),
  close: () => set({ symbol: null }),
}));

export const openTickerDrawer = (symbol: string) => useTickerDrawer.getState().open(symbol);
