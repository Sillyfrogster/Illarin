"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";

export type Named = { id: string; name: string };

// no look is picked while the main one shows
type Choice = {
  looks: Named[];
  look?: Named;
  wear: (id?: string) => void;
};

const ChoiceContext = createContext<Choice>({ looks: [], wear: () => {} });

export const useLookChoice = () => useContext(ChoiceContext);

export function LookChoice({
  children,
  looks,
}: {
  children: ReactNode;
  looks: Named[];
}) {
  const [worn, wear] = useState<string>();
  const choice = useMemo(
    () => ({ look: looks.find((one) => one.id === worn), looks, wear }),
    [looks, worn],
  );
  return <ChoiceContext value={choice}>{children}</ChoiceContext>;
}
