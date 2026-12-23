/** Says why there is nothing in a list. */
export function EmptyState({ text }: { text: string }) {
    return (
        <div className="card text-center text-ink2" style={{ borderStyle: "dashed", padding: "28px 20px", fontSize: 14 }}>
            {text}
        </div>
    );
}
