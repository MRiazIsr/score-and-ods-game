"use client";

import { useTranslations } from "next-intl";
import { setPromoLink } from "@/app/actions/channelLeagues";
import { PictureRow } from "@/app/client/components/leagues/LeaguePictures";
import { SaveForm } from "@/app/client/components/leagues/SaveForm";
import { Input } from "@/app/client/components/ui/Input";
import type { Face } from "@/app/tg/picks";

/** The advertising banner under the header of the mini app: a picture and a link, each saved on its own. */
export function PromoSettings({ leagueId, promo }: { leagueId: string; promo: NonNullable<Face>["promo"] }) {
    const t = useTranslations("channels.promo");
    return (
        <div className="grid gap-4">
            <p className="text-ink2" style={{ fontSize: 14, lineHeight: 1.5 }}>{t("text")}</p>
            <p style={{ fontSize: 14, fontWeight: 600 }}>{t(promo.picture && promo.url ? "on" : "off")}</p>
            <PictureRow leagueId={leagueId} kind="promo" has={promo.picture !== null} />
            <SaveForm save={(form) => setPromoLink(leagueId, String(form.get("link")))} button={t("save")} saved={t("saved")}>
                <Input
                    key={promo.url} // shows the link as it was saved
                    id="promo-link"
                    name="link"
                    type="url"
                    label={t("link")}
                    placeHolder="https://example.com"
                    hint={t("linkHint")}
                    value={promo.url ?? ""}
                    autoComplete="off"
                />
            </SaveForm>
        </div>
    );
}
