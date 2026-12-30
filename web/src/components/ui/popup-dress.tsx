"use client";

import { type CSSProperties, createContext, useContext } from "react";

const Dress = createContext<CSSProperties | undefined>(undefined);

// popups open outside the page they belong to and lose its colors
export const PopupDress = Dress.Provider;
export const usePopupDress = () => useContext(Dress);
