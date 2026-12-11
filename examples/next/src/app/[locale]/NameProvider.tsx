"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type NameState = readonly [name: string, setName: (name: string) => void];

const NameContext = createContext<NameState>(["Ada", () => {}]);

/** The greeting's `{name}`, shared by both pages and edited in the Parameters card. */
export function NameProvider({ children }: { children: ReactNode }) {
  const state = useState("Ada");
  return <NameContext.Provider value={state}>{children}</NameContext.Provider>;
}

export function useName(): NameState {
  return useContext(NameContext);
}
