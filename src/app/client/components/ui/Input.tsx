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
    success,
    validating,
    required = false,
    autoComplete,
}: InputProps) {
    const [focused, setFocused] = useState(false);
    const t = useTranslations("form");
    const inputId = id || `${name}-input`;
    const errorText = Array.isArray(error) ? error[0] : error;

    const borderColor = errorText
        ? "var(--brand-ink)"
        : success && !validating
            ? "var(--success)"
            : focused
                ? "var(--brand)"
                : "var(--line)";

    return (
        <div style={{ marginBottom: 14 }}>
            {label && (
                <label
                    htmlFor={inputId}
                    className="uppercase"
                    style={{
                        display: "block",
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: 0.5,
                        color: focused ? "var(--brand)" : "var(--ink2)",
                        marginBottom: 6,
                    }}
                >
                    {label}
                    {required && <span style={{ color: "var(--brand-ink)", marginLeft: 2 }}>*</span>}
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
                        errorText ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined
                    }
                    style={{
                        width: "100%",
                        padding: "12px 14px",
                        background: "var(--card)",
                        color: "var(--ink)",
                        fontSize: 14,
                        fontFamily: "inherit",
                        border: `1.5px solid ${borderColor}`,
                        borderRadius: 6,
                        outline: "none",
                        transition: "border-color 0.15s, box-shadow 0.15s",
                        boxShadow: focused ? "0 0 0 3px rgba(30,58,138,0.12)" : "none",
                    }}
                />
                {validating && (
                    <p style={{ marginTop: 6, fontSize: 12, color: "var(--ink2)" }}>
                        {t("validating")}
                    </p>
                )}
                {!validating && errorText && (
                    <p id={`${inputId}-error`} style={{ marginTop: 6, fontSize: 12, color: "var(--brand-ink)" }}>
                        {errorText}
                    </p>
                )}
                {!validating && !errorText && success && (
                    <p style={{ marginTop: 6, fontSize: 12, color: "var(--success)" }}>
                        {success}
                    </p>
                )}
                {!validating && !errorText && !success && hint && (
                    <p
                        id={`${inputId}-hint`}
                        style={{ marginTop: 6, fontSize: 12, color: "var(--ink2)", lineHeight: 1.4 }}
                    >
                        {hint}
                    </p>
                )}
            </div>
        </div>
    );
}
