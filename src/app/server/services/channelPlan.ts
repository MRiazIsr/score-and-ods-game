import type { plannedPosts } from "./channelPosting";
import { localDay } from "./channelSchedule";
import type { PostGame } from "./channelTexts";

/** What "Post now" means for the schedule: whether the next scheduled post is then not sent, and the games that go out in no other way. */
export function postNowEffect(
    { scheduled, now }: Awaited<ReturnType<typeof plannedPosts>>, timeZone: string,
): { replacesScheduled: boolean; notScheduled: PostGame[] } {
    const planned = new Set(scheduled?.games.map((g) => g.id));
    return {
        // A day that already has its post is not in the schedule any more.
        replacesScheduled: !!now && !!scheduled && localDay(scheduled.at, timeZone) === now.day,
        notScheduled: now?.games.filter((g) => !planned.has(g.id)) ?? [],
    };
}
