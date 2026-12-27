import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/app/client/components/ui/Button";
import { Input } from "@/app/client/components/ui/Input";
import { type Access, type Failure, request } from "@/app/tg/useLeague";
import { isEmail } from "./useNewPlayer";

/** The email for prizes, given later or changed. `saved`: there is one; which one, the server does not say. */
export function EmailForm({ access, joined, saved, onSaved }: { access: Access; joined: boolean; saved: boolean; onSaved: () => void }) {
    const t = useTranslations("app.email");
    const tJoin = useTranslations("app.join");
    const tFailure = useTranslations("app.failure");
    const [open, setOpen] = useState(false);
    const [email, setEmail] = useState("");
    const [error, setError] = useState<Failure | "wrong" | null>(null);
    const [pending, setPending] = useState(false);

    const save = async () => {
        if (!isEmail(email.trim())) return setError("wrong");
        setPending(true);
        const answer = await request(access, "/email", { email: email.trim() });
        setPending(false);
        if (typeof answer === "string") return setError(answer);
        setOpen(false);
        onSaved();
    };

    return (
        <section className="card grid gap-2 p-4" style={{ fontSize: 14, lineHeight: 1.5 }}>
            {saved ? <p role="status">{t("has")}</p> : <h2 className="font-display text-lg font-bold">{t("heading")}</h2>}
            <p className="text-ink2">{t("text")}{!joined && ` ${t("first")}`}</p>
            {joined && saved && !open && <Button variant="outline" size="sm" className="justify-self-start" onClick={() => setOpen(true)}>{t("change")}</Button>}
            {joined && (!saved || open) && (
                <form
                    noValidate
                    onSubmit={(e) => {
                        e.preventDefault();
                        void save();
                    }}
                >
                    <Input
                        id="prize-email"
                        name="email"
                        type="email"
                        label={tJoin("email")}
                        placeHolder=""
                        autoComplete="email"
                        error={error === "wrong" ? tJoin("emailError") : error ? tFailure(error) : undefined}
                        onChange={({ target }) => {
                            setEmail(target.value);
                            setError(null);
                        }}
                    />
                    <Button type="submit" pending={pending}>{t("save")}</Button>
                </form>
            )}
        </section>
    );
}
