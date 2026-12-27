/**
 * Server-side error helpers: structured logging.
 *
 * Rules:
 *  - Never leak raw error messages or stack traces to the client.
 *  - Always log full context server-side (console → captured by Docker / journald).
 */

type LogContext = Record<string, string | number | boolean | null | undefined>;

interface PrismaLikeError {
    code?: string;
    message?: string;
    meta?: Record<string, unknown>;
}

const isPrismaError = (e: unknown): e is PrismaLikeError =>
    !!e && typeof e === "object" && "code" in e && typeof (e as PrismaLikeError).code === "string";

/** A unique index on the column `field` refused the row: somebody else was faster. */
export const isUniqueViolation = (e: unknown, field: string): boolean => {
    if (!isPrismaError(e) || e.code !== "P2002") return false;
    // With a driver adapter Prisma names the index, not the columns; its migrations name it <table>_<column>_key.
    const { cause } = (e.meta?.driverAdapterError ?? {}) as { cause?: { table?: string; constraint?: { index?: string } } };
    return cause?.constraint?.index === `${cause?.table}_${field}_key`;
};

/**
 * Log an error with a named context tag + structured metadata.
 * Goes to stdout/stderr → journald on the VPS.
 */
export function logError(
    tag: string,
    err: unknown,
    context: LogContext = {},
): void {
    const base = {
        tag,
        ...context,
        message: err instanceof Error ? err.message : String(err),
    };
    if (isPrismaError(err)) {
        console.error(`[${tag}]`, {
            ...base,
            prismaCode: err.code,
            prismaMeta: err.meta,
        });
    } else {
        console.error(`[${tag}]`, base, err instanceof Error ? err.stack : undefined);
    }
}
