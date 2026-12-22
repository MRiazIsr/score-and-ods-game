export type SessionUser = {
    userId: string;
    userName: string;
    tag: string | null;
    email: string | null;
    isAdmin: boolean;
};

export type SessionData = {
    user: SessionUser;
    isLoggedIn: boolean;
    locale?: string;
    /** `users.session_version` at sign-in; the session ends when the account's version moves on. */
    sessionVersion?: number;
    /** Refreshed by getSession() on every request: the player still has a generated username. */
    needsUsername?: boolean;
};

/** An authenticated account, ready for openSession(). */
export type SignedIn = {
    sessionUser: SessionUser;
    sessionVersion: number;
};

export type SessionOptions = {
    password: string;
    cookieName: string;
    ttl: number;
    cookieOptions: {
        secure: boolean;
    };
};

/** Input shape for sign-up form validation. */
export type SignUpInput = {
    email: string;
    password: string;
};

/** Input shape for sign-in form validation. */
export type SignInInput = {
    /** Email or username, trimmed and lower-cased. */
    identifier: string;
    password: string;
};

export const EMPTY_SESSION_USER: SessionUser = {
    userId: "",
    userName: "",
    tag: null,
    email: null,
    isAdmin: false,
};
