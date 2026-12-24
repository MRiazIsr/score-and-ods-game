"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PickInput } from "@/app/server/services/channelPlay";
import type { Telegram } from "./useTelegram";

/** Keys of the texts under app.failure. */
export type Failure = "reopen" | "blocked" | "notFound" | "tooMany" | "network";

const FAILURES: Record<number, Failure> = { 401: "reopen", 403: "blocked", 404: "notFound", 429: "tooMany" };
const TIMEOUT_MS = 20_000;
const SAME_RETURN_MS = 1000;

/** `skew`: the server's clock minus the clock of the device, which can be wrong by hours. */
export type Answer<T> = T & { skew: number };

/** With `picks` it saves them, otherwise it reads. */
export async function request<T extends object>({ initData, code }: Telegram, path: string, picks?: PickInput[]): Promise<Answer<T> | Failure> {
    if (!/^\w+$/.test(code)) return "notFound"; // it goes into the path
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(`/api/tg/league/${code}${path}`, {
            method: picks ? "PUT" : "GET",
            headers: { Authorization: `tma ${initData}`, ...(picks && { "Content-Type": "application/json" }) },
            body: picks && JSON.stringify({ picks }),
            signal: abort.signal,
        });
        // Before the status: an error page of somebody in between is not JSON, and not an answer of ours.
        const body = await response.json();
        if (!response.ok) return FAILURES[response.status] ?? "network";
        return { ...body, skew: Date.parse(response.headers.get("date") ?? "") - Date.now() || 0 };
    } catch {
        return "network";
    } finally {
        clearTimeout(timer);
    }
}

/** Each call takes a turn, and gives a function that tells whether it is still the newest one. */
export function takeTurns() {
    let last = 0;
    return () => {
        const mine = ++last;
        return () => mine === last;
    };
}

/** Reads at once and on every return to the page. After a failure the last data stays. */
export function useLeague<T extends object>(telegram: Telegram, path: string) {
    const [data, setData] = useState<Answer<T> | null>(null);
    const [failure, setFailure] = useState<Failure | null>(null);
    const [takeTurn] = useState(takeTurns);
    const lastRead = useRef(0);

    const load = useCallback(async () => {
        lastRead.current = Date.now();
        const isNewest = takeTurn();
        const answer = await request<T>(telegram, path);
        if (!isNewest()) return;
        if (typeof answer === "string") return setFailure(answer);
        setFailure(null);
        setData(answer);
    }, [telegram, path, takeTurn]);

    useEffect(() => {
        const app = window.Telegram?.WebApp;
        // Telegram can hide the app without hiding the page. When both events come, one read is enough.
        const read = () => {
            if (!document.hidden && Math.abs(Date.now() - lastRead.current) > SAME_RETURN_MS) void load();
        };
        read();
        document.addEventListener("visibilitychange", read);
        app?.onEvent("activated", read);
        return () => {
            document.removeEventListener("visibilitychange", read);
            app?.offEvent("activated", read);
        };
    }, [load]);

    const change = (update: (data: Answer<T>) => Answer<T>) => {
        takeTurn(); // an answer still on its way is older than this change
        setFailure(null);
        setData((old) => old && update(old));
    };

    return { data, failure, load, change };
}
