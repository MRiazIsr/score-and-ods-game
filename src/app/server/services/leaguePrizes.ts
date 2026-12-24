// The rules of the prizes of a league, see docs/superpowers/specs/2026-12-24-league-prizes-design.md

export type Prize = { text: string } & ({ from: number; to: number } | { fromBottom: number });

export interface Winner<T> { place: number; fromBottom: boolean; text: string; player: T }

/** `table`: only those who take part, best first. Top places in order, the one from the bottom last. */
export function winners<T extends { points: number }>(table: T[], prizes: Prize[]): Winner<T>[] {
    const top = prizes.flatMap((p) => ("from" in p ? [p] : [])).sort((a, b) => a.from - b.from);
    const prizeOf = (place: number) => top.find((p) => p.from <= place && place <= p.to);

    const won: Winner<T>[] = [];
    table.forEach((player, i) => {
        const prize = prizeOf(i + 1);
        if (prize && player.points > 0) won.push({ place: i + 1, fromBottom: false, text: prize.text, player });
    });
    for (const prize of prizes) {
        if (!("fromBottom" in prize)) continue;
        const place = table.length - prize.fromBottom + 1;
        if (place >= 1 && !prizeOf(place)) won.push({ place, fromBottom: true, text: prize.text, player: table[place - 1] });
    }
    return won;
}

/** What decides the order of a table. Those equal in all of it share a place. */
export interface Standing { points: number; exact: number; goalDiff: number; outcome: number }

/** The places that the group of the player at `index` shares, "100–200", or the one place. */
export function placeRange(table: Standing[], index: number): string {
    const me = table[index];
    const equal = (i: number) => {
        const other = table[i];
        return other !== undefined && other.points === me.points && other.exact === me.exact
            && other.goalDiff === me.goalDiff && other.outcome === me.outcome;
    };
    let first = index;
    let last = index;
    while (equal(first - 1)) first--;
    while (equal(last + 1)) last++;
    return first === last ? `${first + 1}` : `${first + 1}–${last + 1}`;
}
