"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** False on the server and in the first client render, so that hydration matches; true after it. */
export const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);
