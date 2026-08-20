"use client";

import { createContext, createElement, useContext, useState, type ReactNode } from "react";

type Refresh = { tick: number; bump: () => void };

const RefreshContext = createContext<Refresh>({ tick: 0, bump: () => {} });

export function RefreshProvider({ children }: { children: ReactNode }) {
  const [tick, setTick] = useState(0);
  return createElement(
    RefreshContext.Provider,
    { value: { tick, bump: () => setTick((n) => n + 1) } },
    children,
  );
}

export function useRefresh(): Refresh {
  return useContext(RefreshContext);
}
