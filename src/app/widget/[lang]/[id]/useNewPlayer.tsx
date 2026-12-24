import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/app/client/components/ui/Input";
import type { Failure } from "@/app/tg/useLeague";

const FIELDS = ["name", "tag", "email"] as const;
type Field = (typeof FIELDS)[number];

export const isEmail = (text: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text);

/** What a visitor enters with the first picks. The server checks it again. `prizes`: without them nobody is asked for an email. */
export function useNewPlayer({ prizes, keep }: { prizes: boolean; keep: () => void }) {
    const lang = useLocale();
    const t = useTranslations("app.join");
    const taken = useTranslations("app.failure")("taken");
    const [typed, setTyped] = useState<Record<Field, string>>({ name: "", tag: "", email: "" });
    const [wrong, setWrong] = useState<Field[]>([]);
    /** The tag of the last request: "taken" is said about this one only. */
    const [sent, setSent] = useState("");

    const values = { name: typed.name.trim(), tag: typed.tag.trim().replace(/^@/, "").toLowerCase(), email: prizes ? typed.email.trim() : "" };

    const body = () => {
        const errors = FIELDS.filter((field) =>
            field === "name" ? !values.name || values.name.length > 32
            : field === "tag" ? !/^[a-z0-9_]{2,32}$/.test(values.tag)
            : values.email !== "" && !isEmail(values.email));
        setWrong(errors);
        if (errors.length) {
            document.getElementById(`new-${errors[0]}`)?.focus();
            return null;
        }
        setSent(values.tag);
        keep();
        return { player: { ...values, email: values.email || undefined } };
    };

    const field = (name: Field, failure: Failure | null) => (
        <Input
            id={`new-${name}`}
            name={name}
            type={name === "email" ? "email" : "text"}
            label={t(name)}
            placeHolder=""
            hint={name === "name" ? undefined : t(`${name}Hint`)}
            error={wrong.includes(name) ? t(`${name}Error`) : name === "tag" && failure === "taken" && sent === values.tag ? taken : undefined}
            required={name !== "email"}
            autoComplete={name === "email" ? "email" : name === "name" ? "given-name" : "off"}
            onChange={({ target }) => {
                setTyped((old) => ({ ...old, [name]: target.value }));
                setWrong((old) => old.filter((x) => x !== name));
            }}
        />
    );

    const fields = (failure: Failure | null) => (
        <fieldset>
            <legend className="font-display mb-3 text-lg font-bold">{t("heading")}</legend>
            {field("name", failure)}
            {field("tag", failure)}
            {prizes && field("email", failure)}
            <p className="text-ink2" style={{ fontSize: 13, lineHeight: 1.5 }}>
                {t("seen")} {t("browser")}{" "}
                <a href={`/privacy?lang=${lang}`} target="_blank" rel="noopener" className="underline">{t("privacy")}</a>
            </p>
        </fieldset>
    );

    return { fields, body, hasEmail: values.email !== "" };
}
