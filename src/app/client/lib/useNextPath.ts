"use client";

import { useSearchParams } from "next/navigation";
import { NEXT_PARAM, safeNextPath } from "@/app/lib/auth/nextPath";

/** The page to open after sign-in, from the address of the current page. */
export const useNextPath = (): string => safeNextPath(useSearchParams().get(NEXT_PARAM));
