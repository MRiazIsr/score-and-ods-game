/** Two letters for a player or a league without a picture. */
export function initials(name: string): string {
    const parts = name.replace(/^@/, "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "??";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
