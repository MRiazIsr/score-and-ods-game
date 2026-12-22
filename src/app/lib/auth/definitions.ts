import { z } from "zod";
import type { SessionOptions } from "./types";
import { getRequiredEnv } from "@/app/lib/helpers/envHeplper";

/** Messages are keys under `auth.validation`; the server actions translate them. */
export const PasswordSchema = z
    .string()
    .min(8, { message: "passwordMin" })
    .regex(/[a-zA-Z]/, { message: "passwordLetter" })
    .regex(/[0-9]/, { message: "passwordNumber" })
    .regex(/[^a-zA-Z0-9]/, { message: "passwordSpecial" });

export const EmailSchema = z.string().trim().toLowerCase().email({ message: "emailInvalid" });

export const UsernameSchema = z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_]{2,32}$/, { message: "usernameFormat" });

export const SignUpFormSchema = z.object({ email: EmailSchema, password: PasswordSchema });

export const SignInFormSchema = z.object({
    identifier: z.string().trim().toLowerCase().min(1, { message: "required" }),
    password: z.string().min(1, { message: "required" }),
});

export const sessionOptions: SessionOptions = {
    password: getRequiredEnv('SESSION_PASSWORD'),
    cookieName: getRequiredEnv('SESSION_COOKIE_NAME'),
    ttl: 60 * 60 * 24 * 30,
    cookieOptions: {
        secure: process.env.NODE_ENV === 'production',
    },
};

export type FormState =
    | {
        errors?: {
            email?: string[];
            identifier?: string[];
            userName?: string[];
            password?: string[];
        };
        /** What the form shows again after a failed submit. Never a password. */
        values?: {
            email?: string;
            identifier?: string;
            userName?: string;
        };
        message?: string;
        success?: boolean;
    }
    | undefined;
