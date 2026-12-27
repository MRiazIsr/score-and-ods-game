"use client";

import { useState, useEffect, useId, useRef } from "react";
import Image from "next/image";
import { TOURNAMENT_CODES, TOURNAMENTS, type TournamentCode } from "@/app/server/modules/leagues/tournaments";

interface CompetitionDropdownProps {
    selected: TournamentCode;
    onSelect: (code: TournamentCode) => void;
}

export function CompetitionDropdown({ selected, onSelect }: CompetitionDropdownProps) {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const listId = useId();

    const close = () => {
        setIsOpen(false);
        buttonRef.current?.focus();
    };

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    return (
        <div
            className="relative shrink-0"
            ref={dropdownRef}
            onKeyDown={(e) => {
                if (e.key === "Escape" && isOpen) close();
            }}
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setIsOpen(false);
            }}
        >
            <button
                ref={buttonRef}
                type="button"
                aria-expanded={isOpen}
                aria-controls={listId}
                onClick={() => setIsOpen(!isOpen)}
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 12px 8px 8px",
                    background: "var(--card)",
                    border: "1.5px solid var(--line)",
                    borderRadius: "var(--r-md)",
                    color: "var(--ink)",
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: "pointer",
                    transition: "border-color 0.15s",
                }}
            >
                <span className="flex items-center gap-2">
                    <span
                        style={{
                            background: "var(--plate)",
                            borderRadius: "50%",
                            width: 28,
                            height: 28,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                        }}
                    >
                        <Image src={TOURNAMENTS[selected].emblem} alt="" width={20} height={20} className="object-contain" />
                    </span>
                    <span className="whitespace-nowrap">{TOURNAMENTS[selected].name}</span>
                </span>
                <svg
                    aria-hidden
                    className={`transition-transform ${isOpen ? "rotate-180" : ""}`}
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <polyline points="6 9 12 15 18 9" />
                </svg>
            </button>

            {isOpen && (
                <div
                    id={listId}
                    className="card overflow-hidden"
                    style={{
                        position: "absolute",
                        top: "calc(100% + 6px)",
                        left: 0,
                        minWidth: 220,
                        boxShadow: "0 12px 32px rgba(15,25,15,0.10)",
                        zIndex: 50,
                    }}
                >
                    {TOURNAMENT_CODES.map((code) => {
                        const { name, emblem } = TOURNAMENTS[code];
                        const active = code === selected;
                        return (
                            <button
                                key={code}
                                type="button"
                                aria-pressed={active}
                                className="focus-inset"
                                onClick={() => {
                                    onSelect(code);
                                    close();
                                }}
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 10,
                                    width: "100%",
                                    padding: "10px 14px",
                                    background: active ? "var(--brand-soft)" : "transparent",
                                    color: active ? "var(--brand)" : "var(--ink)",
                                    border: "none",
                                    textAlign: "left",
                                    cursor: "pointer",
                                    fontSize: 14,
                                    fontWeight: active ? 700 : 500,
                                }}
                            >
                                <span
                                    style={{
                                        background: "var(--plate)",
                                        borderRadius: "50%",
                                        width: 24,
                                        height: 24,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                    }}
                                >
                                    <Image src={emblem} alt="" width={16} height={16} className="object-contain" />
                                </span>
                                <span>{name}</span>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
