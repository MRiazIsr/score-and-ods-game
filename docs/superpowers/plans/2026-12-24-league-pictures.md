# Banner and Avatar of a Private League Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner of a private league uploads a banner and an avatar; members and invited players see them.

**Architecture:** A route handler takes the raw file, `sharp` turns it into a small WebP, `aws4fetch` signs the request that puts it into a private bucket. The app serves pictures at `/league-image/{key}`.

**Spec:** `docs/superpowers/specs/2026-12-24-private-leagues-design.md`, its second pull request.

## Global Constraints

- New direct dependencies: `sharp` (already installed with Next.js) and `aws4fetch`. No other.
- JPG, PNG, WebP by content, up to 5 MB; output WebP 256 × 256 or 1600 × 400, without metadata. 20 uploads an hour for one player.
- Without all five `HETZNER_OBJECT_STORAGE_*` values the upload is hidden and refused; everything else works.
- Hetzner: virtual-host addresses (`{bucket}.fsn1.your-objectstorage.com`), Signature V4. Bucket names are unique across all of Hetzner.
- Keys and secrets never reach a log, an answer or the browser. The container has 768 MB of memory and a read-only file system.

## Review Focus

1. A photo straight from a phone: turned the right way, without its location. (Task 1)
2. A file that is not what its name says, a huge or a broken picture: a clear message, nothing stored. (Tasks 1, 2)
3. Storage is down: the old picture stays, the page works with initials. (Tasks 1, 2)
4. Somebody who is not the owner, or a removed owner session, uploads: refused before the file is processed. (Task 2)
5. Replacing, removing and deleting a league leave no old files behind. (Task 2)

## Tasks

- [ ] **1. Picture and storage.** `src/app/lib/leaguePictures.ts` (kinds, sizes, limits, address; client-safe), `src/app/server/services/leaguePicture.ts` (`toLeaguePicture(input, kind): Promise<Buffer | null>`),
  `src/app/server/services/pictureStorage.ts` (`isPictureStorageConfigured`, `putPicture(body): Promise<key>`, `readPicture(key)`, `removePicture(key)`, which never throws).
- [ ] **2. Upload.** Columns `avatar_key`, `banner_key`; `privateLeagueRepository.isOwner`, `setPicture(id, ownerId, kind, key | null): Promise<{ replaced: string | null } | null>`, `delete` answers with the keys to remove.
  Routes `POST` and `DELETE /api/league/[id]/picture/[kind]`, `GET /league-image/[key]`.
- [ ] **3. Pages.** Pictures in `LeagueAvatar` and `LeagueBand`, in the list of leagues and on the invite page; `LeaguePictures` in "Manage the league"; texts in both languages; the five values in `deploy/docker-compose.yml`, both `.env.example`, `README.md`, `deploy/README.md`.
- [ ] **4. Browser** with a local stand-in for S3, one independent review, pull request, green CI, merge, check of the site. After the owner has added the keys: one real upload.
