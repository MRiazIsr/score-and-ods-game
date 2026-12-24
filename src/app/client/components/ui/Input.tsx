"use client";

import { InputProps } from "@/app/client/components/types";
import { useState } from "react";
import { useTranslations } from "next-intl";

export function Input({
    label,
    name,
    id,
    type = "text",
    value,
    placeHolder,
    onChange,
    onBlur,
    error,
    hint,
    keepHint,
    success,
    validating,
    required = false,
    autoComplete,
}: InputProps) {
    const [focused, setFocused] = useState(false);
    const t = useTranslations("form");
    const inputId = id || `${name}-input`;
    const errorText = Array.isArray(error) ? error[0] : error;

    const showHint = !!hint && !validating && !success && (!errorText || keepHint);

    const borderColor = errorText
        ? "var(--brand-ink)"
        : success && !validating
            ? "var(--success)"
            : focused
                ? "var(--brand)"
                : "var(--field-line)";

    return (
        <div style={{ marginBottom: 14 }}>
            {label && (
                <label
                    htmlFor={inputId}
                    className="uppercase"
                    style={{
                        display: "block",
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: 0.5,
                        color: focused ? "var(--brand)" : "var(--ink2)",
                        marginBottom: 6,
                    }}
                >
                    {label}
                    {required && <span aria-hidden style={{ color: "var(--brand-ink)", marginLeft: 2 }}>*</span>}
                </label>
            )}
            <div className="relative">
                <input
                    id={inputId}
                    type={type}
                    name={name}
                    defaultValue={value}
                    placeholder={placeHolder}
                    onChange={onChange}
                    onBlur={(e) => {
                        setFocused(false);
                        onBlur?.(e);
                    }}
                    required={required}
                    autoComplete={autoComplete}
                    onFocus={() => setFocused(true)}
                    aria-invalid={!!errorText}
                    aria-describedby={
                        [errorText && `${inputId}-error`, showHint && `${inputId}-hint`].filter(Boolean).join(" ") || undefined
                    }
                    style={{
                        width: "100%",
                        padding: "12px 14px",
                        background: "var(--card)",
                        color: "var(--ink)",
                        fontSize: 16,
                        fontFamily: "inherit",
                        border: `1.5px solid ${borderColor}`,
                        borderRadius: "var(--r-md)",
                        transition: "border-color 0.15s",
                    }}
                />
                <div aria-live="polite">
                {validating && (
                    <p style={{ marginTop: 6, fontSize: 13, color: "var(--ink2)" }}>
                        {t("validating")}
                    </p>
                )}
                {!validating && errorText && (
                    <p id={`${inputId}-error`} style={{ marginTop: 6, fontSize: 13, color: "var(--brand-ink)" }}>
                        {errorText}
                    </p>
                )}
                {!validating && !errorText && success && (
                    <p style={{ marginTop: 6, fontSize: 13, color: "var(--success)" }}>
                        {success}
                    </p>
                )}
                {showHint && (
                    <p
                        id={`${inputId}-hint`}
                        style={{ marginTop: 6, fontSize: 13, color: "var(--ink2)", lineHeight: 1.4 }}
                    >
                        {hint}
                    </p>
                )}
                </div>
            </div>
        </div>
    );
}
