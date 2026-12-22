import type { FormState } from "@/app/lib/auth/definitions";

/**
 * The server's refusal of exactly this username. It beats the live check, which was asked
 * earlier and may still say "free" about a name that somebody else has just taken.
 */
export function usernameRefusal(state: FormState, typed: string): string[] | undefined {
    return typed === state?.values?.userName ? state?.errors?.userName : undefined;
}
