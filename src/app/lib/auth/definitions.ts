import { z } from "zod";
import type { SessionOptions } from "./types";
import { getRequiredEnv } from "@/app/lib/helpers/envHeplper";

/** Messages are keys of `auth.validation`: the action translates them with `fieldErrorsOf`. */
export const SignUpFormSchema = z.object({
    tag: z
        .string()
        .trim()
        .max(64, { message: "tagLong" })
        .optional()
        .or(z.literal("").transform(() => undefined)),
    email: z
        .string()
        .trim()
        .toLowerCase()
        .email({ message: "email" }),
    userName: z
        .string()
        .trim()
        .toLowerCase()
        .min(2, { message: "usernameFormat" })
        .max(32, { message: "usernameFormat" })
        .regex(/^[a-z0-9_]+$/, {
            message: "usernameFormat",
        }),
    password: z
        .string()
        .min(8, { message: "passwordShort" })
        .regex(/[a-zA-Z]/, { message: "passwordLetter" })
        .regex(/[0-9]/, { message: "passwordDigit" })
        .regex(/[^a-zA-Z0-9]/, { message: "passwordSymbol" }),
});

export const SignInFormSchema = z.object({
    userName: z
        .string()
        .trim()
        .toLowerCase()
        .min(2, { message: "usernameShort" }),
    password: z
        .string()
        .min(8, { message: "passwordShort" }),
});

export const sessionOptions: SessionOptions = {
    password: getRequiredEnv('SESSION_PASSWORD'),
    cookieName: getRequiredEnv('SESSION_COOKIE_NAME'),
    cookieOptions: {
        secure: process.env.NODE_ENV === 'production',
    },
};

/** Every field's problems as translated text. */
export function fieldErrorsOf<T>(error: z.ZodError<T>, t: (key: string) => string) {
    const translated: { [K in keyof T]?: string[] } = {};
    for (const [field, keys] of Object.entries(error.flatten().fieldErrors) as [keyof T, string[]][]) {
        translated[field] = keys.map((key) => t(key));
    }
    return translated;
}

export type FormState =
    | {
        errors?: {
            tag?: string[];
            email?: string[];
            userName?: string[];
            password?: string[];
        };
        errorCode?: number;
        values?: {
            tag?: string;
            email?: string;
            userName?: string;
            password?: string;
        };
        message?: string;
        success?: boolean;
    }
    | undefined;
