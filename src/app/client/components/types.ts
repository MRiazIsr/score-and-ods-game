
import React from "react";

export interface InputProps {
    name: string;
    id: string;
    type: string;
    value?: string;
    placeHolder: string;
    required?: boolean;
    label?: string;
    hint?: string;
    error?: string[] | string;
    success?: string;
    validating?: boolean;
    autoComplete?: string;
    onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
    onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
    validation?: (value: string) => string;
}
