import type { Sport } from "@/app/server/modules/leagues/tournaments";

export interface TeamNames { name: string; tla: string }

/** By the short code. A team that is not here keeps the name of the source. */
const RUSSIAN: Partial<Record<Sport, Record<string, string>>> = {
    hockey: {
        ANA: "Анахайм", BOS: "Бостон", BUF: "Баффало", CGY: "Калгари", CAR: "Каролина", CHI: "Чикаго", COL: "Колорадо",
        CBJ: "Коламбус", DAL: "Даллас", DET: "Детройт", EDM: "Эдмонтон", FLA: "Флорида", LAK: "Лос-Анджелес",
        MIN: "Миннесота", MTL: "Монреаль", NSH: "Нэшвилл", NJD: "Нью-Джерси", NYI: "Айлендерс", NYR: "Рейнджерс",
        OTT: "Оттава", PHI: "Филадельфия", PIT: "Питтсбург", SEA: "Сиэтл", SJS: "Сан-Хосе", STL: "Сент-Луис",
        TBL: "Тампа-Бэй", TOR: "Торонто", UTA: "Юта", VAN: "Ванкувер", VGK: "Вегас", WSH: "Вашингтон", WPG: "Виннипег",
    },
};

export const russianName = (sport: Sport, team: TeamNames): string => RUSSIAN[sport]?.[team.tla] ?? team.name;
