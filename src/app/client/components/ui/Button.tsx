import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, Ref } from "react";

interface Look {
    /** primary: the one main action; brand: a second important one; outline: the rest; danger: opens a question before something is lost. */
    variant?: keyof typeof VARIANTS;
    size?: keyof typeof SIZES;
}

// Whole class names, so that Tailwind finds them. The styles are in globals.css.
const VARIANTS = { primary: "btn-primary", brand: "btn-brand", outline: "btn-outline", danger: "btn-danger" };
const SIZES = { sm: "btn-sm", md: "", lg: "btn-lg" };

/** For the rare element that is neither a button nor a link of ours. */
export const buttonClass = ({ variant = "primary", size = "md" }: Look, className = "") =>
    ["btn", VARIANTS[variant], SIZES[size], className].filter(Boolean).join(" ");

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & Look & {
    ref?: Ref<HTMLButtonElement>;
    /** Being sent: disabled, and shown as busy. */
    pending?: boolean;
};

export function Button({ variant, size, pending, disabled, className, type = "button", ...rest }: ButtonProps) {
    return (
        <button
            type={type}
            disabled={disabled || pending}
            aria-busy={pending || undefined}
            className={buttonClass({ variant, size }, className)}
            {...rest}
        />
    );
}

export function ButtonLink({ variant, size, className, ...rest }: ComponentProps<typeof Link> & Look) {
    return <Link className={buttonClass({ variant, size }, className)} {...rest} />;
}
