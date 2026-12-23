'use client';
import {XCircle, X} from 'lucide-react';
import {useState} from 'react';
import {useTranslations} from 'next-intl';
import {useHydrated} from '@/app/client/lib/useHydrated';

interface ErrorNotificationProps {
    error: string | undefined;
    /** Pass the form state: a new submit then shows the notice again, even with the same text.
     *  Has to be the same value between submits, not one created in render. */
    trigger?: unknown;
    onClose?: () => void;
}

export function ErrorNotification({
                                      error,
                                      trigger,
                                      onClose,
                                  }: ErrorNotificationProps) {
    const t = useTranslations("aria");
    // Added to the page after hydration: screen readers may skip an alert that was there from the start.
    const hydrated = useHydrated();
    // Stays until closed or sent again: not everyone can read it within a few seconds.
    const [show, setShow] = useState(true);
    const [shown, setShown] = useState({ error, trigger });
    if (error !== shown.error || trigger !== shown.trigger) {
        setShown({ error, trigger });
        setShow(true);
    }

    const handleClose = () => {
        setShow(false);
        onClose?.();
    };

    if (!error || !show || !hydrated) return null;

    return (
        <div
            role="alert"
            className="flex items-center gap-3 animate-in slide-in-from-top duration-300"
            style={{
                marginBottom: 16,
                padding: "10px 12px",
                background: "var(--error-wash)",
                border: "1px solid var(--error-line)",
                borderRadius: "var(--r-md)",
                color: "var(--loss-ink)",
            }}
        >
            <XCircle className="h-5 w-5 flex-shrink-0" aria-hidden />
            <p style={{ flex: 1, fontSize: 14, fontWeight: 600, lineHeight: 1.4 }}>{error}</p>
            <button
                type="button"
                onClick={handleClose}
                aria-label={t("closeNotice")}
                className="flex flex-shrink-0 items-center justify-center"
                style={{ width: 44, height: 44, margin: "-10px -12px -10px 0" }}
            >
                <X className="h-4 w-4" aria-hidden />
            </button>
        </div>
    );
}
