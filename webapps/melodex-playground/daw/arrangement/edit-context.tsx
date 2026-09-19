"use client";

import { createContext, useContext, type Dispatch, type RefObject, type SetStateAction } from "react";

export type ClipPreview = {
  starts: Record<string, number>;
  lengths: Record<string, number>;
};

type ArrangementEditContextValue = {
  preview: ClipPreview | null;
  setPreview: Dispatch<SetStateAction<ClipPreview | null>>;
  contentRef: RefObject<HTMLDivElement | null>;
};

export const ArrangementEditContext = createContext<ArrangementEditContextValue | null>(null);

export function useArrangementEdit(): ArrangementEditContextValue {
  const value = useContext(ArrangementEditContext);
  if (!value) {
    throw new Error("Arrangement clip edit requires ArrangementEditContext");
  }
  return value;
}
