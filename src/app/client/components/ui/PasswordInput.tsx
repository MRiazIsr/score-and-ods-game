"use client";

import { EyeIcon, EyeSlashIcon } from "@heroicons/react/24/outline";
import { Input } from "@/app/client/components/ui/Input";
import { useState } from "react";
import { useTranslations } from "next-intl";

export function PasswordInput({
    value,
    error,
    label,
    hint,
    onChange,
    autoComplete,
}: {
    value?: string;
    error?: string | string[];
    label?: string;
    hint?: string;
    onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
    autoComplete?: string;
}) {
    const t = useTranslations("aria");
    const [showPassword, setShowPassword] = useState(false);

    return (
        <div className="relative">
            <Input
                name="password"
                id="password"
                type={showPassword ? "text" : "password"}
                value={value || ""}
                placeHolder="••••••••"
                label={label}
                error={error}
                hint={hint}
                onChange={onChange}
                autoComplete={autoComplete}
            />
            <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? t("hidePassword") : t("showPassword")}
                style={{
                    position: "absolute",
                    right: 2,
                    top: label ? 26 : 2,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: 44,
                    height: 44,
                    background: "transparent",
                    border: "none",
                    color: "var(--ink2)",
                    cursor: "pointer",
                }}
            >
                {showPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
            </button>
        </div>
    );
}
