/**
 * Channel posts entry point: sends every post that is due and exits. A systemd timer runs it every 5 minutes.
 * `--set-webhook` points the bot's webhook at this site, `--check` shows whose token is configured.
 *
 * Build: `npm run channel-posts:build` → dist/channelPosts/index.js
 * Run:   `node dist/channelPosts/index.js [--set-webhook | --check]`
 */
import { run } from "./run";
import { prisma } from "@/app/server/db/client";
import { runDuePosts } from "@/app/server/modules/telegram/posting";

run(process.argv.slice(2), { runDuePosts })
    .then((code) => {
        return prisma.$disconnect().then(() => process.exit(code));
    })
    .catch((err) => {
        console.error("[channels] fatal error:", err);
        return prisma.$disconnect().then(() => process.exit(1));
    });
