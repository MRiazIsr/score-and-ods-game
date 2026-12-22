'use client';
import {XCircle, X} from 'lucide-react';
import {useState, useEffect} from 'react';
import {useTranslations} from 'next-intl';

interface ErrorNotificationProps {
    error: string | undefined;
    /** Pass the form state: a new submit then shows the notice again, even with the same text. */
    trigger?: unknown;
    onClose?: () => void;
    duration?: number;
}

export function ErrorNotification({
                                      error,
                                      trigger,
                                      onClose,
                                      duration = 5000,
                                  }: ErrorNotificationProps) {
    const t = useTranslations("aria");
    const [show, setShow] = useState(false);
    useEffect(() => {
        if (error) {
            setShow(true);
            const timer = setTimeout(() => {
                setShow(false);
            }, duration);
            return () => clearTimeout(timer);
        }
    }, [error, trigger, duration]);

    const handleClose = () => {
        setShow(false);
        onClose?.();
    };

    if (!error || !show) return null;

    return (
        <div
            role="alert"
            className="flex items-center gap-3 animate-in slide-in-from-top duration-300"
            style={{
                marginBottom: 16,
                padding: "10px 12px",
                background: "var(--error-wash)",
                border: "1px solid var(--error-line)",
                borderRadius: 6,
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
