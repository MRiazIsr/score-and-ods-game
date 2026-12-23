import { cache } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/app/actions/auth";
import { withNext } from "@/app/lib/auth/nextPath";
import { privateLeagueRepository } from "@/app/server/db/repositories/privateLeagueRepository";
import { previewMetadata, tShare } from "@/app/server/services/matchShare";
import InviteClient from "./InviteClient";

type InviteParams = { params: Promise<{ code: string }> };

const findInvite = cache(async (code: string) =>
    /^[a-z0-9]{10}$/.test(code) ? privateLeagueRepository.findByInviteCode(code) : null,
);

/** Whoever has the link sees this, and so do the messengers that make a preview of it. */
export async function generateMetadata({ params }: InviteParams): Promise<Metadata> {
    const league = await findInvite((await params).code);
    const robots = { index: false };
    if (!league) return { robots };
    const title = tShare("inviteTitle", { name: league.name });
    const text = tShare("inviteText", { owner: league.owner.username, competition: league.competition.name });
    return { ...previewMetadata(title, text, "/og/default.png"), title, description: text, robots };
}

export default async function InvitePage({ params }: InviteParams) {
    const { code } = await params;
    const [league, session] = await Promise.all([findInvite(code), getSession()]);
    const here = `/j/${encodeURIComponent(code)}`;

    if (league && session.isLoggedIn) {
        if (session.needsUsername) redirect(withNext("/welcome", here));
        if (await privateLeagueRepository.isMember(league.id, session.user.userId)) redirect(`/league/${league.id}`);
    }
    return (
        <InviteClient
            code={code}
            signedIn={session.isLoggedIn}
            loginHref={withNext("/login", here)}
            signupHref={withNext("/signup", here)}
            league={
                league && {
                    name: league.name,
                    competition: league.competition.name,
                    owner: league.owner.username,
                    members: league._count.members,
                }
            }
        />
    );
}
