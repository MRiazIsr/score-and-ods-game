import type { ReactNode } from "react";
import { requireUser } from "@/app/lib/auth/requireUser";
import { AppFrame } from "./AppFrame";

interface ProtectedLayoutProps {
    children: ReactNode;
}

export default async function ProtectedLayout({ children }: ProtectedLayoutProps) {
    const session = await requireUser();
    return <AppFrame user={session.user}>{children}</AppFrame>;
}
