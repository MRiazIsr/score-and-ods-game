#!/usr/bin/env bash
# Switches on banners and avatars of private leagues. Run once on your computer: bash deploy/setup-pictures.sh
# Before it: Hetzner Console -> project -> Security -> S3 Credentials -> Generate credentials.
# Creates a private bucket, tries it out, hands the keys to GitHub and starts a deploy. Safe to run again.
set -euo pipefail

REPO=MRiazIsr/score-and-ods-game
REGION=nbg1
BUCKET=${1:-pickthescore-league-pictures} # unique across all of Hetzner
URL="https://$BUCKET.$REGION.your-objectstorage.com"

stop() { echo "STOP: $*" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || stop "sign in first: gh auth login"

read -rsp "Access key (not shown): " ACCESS; echo
read -rsp "Secret key (not shown): " SECRET; echo
[[ $ACCESS =~ ^[A-Za-z0-9]+$ && $SECRET =~ ^[A-Za-z0-9/+=]+$ ]] || stop "the keys look wrong: letters and digits only, without spaces"

BODY=$(mktemp); trap 'rm -f "$BODY"' EXIT
# Prints the status, leaves the answer in $BODY. The keys go through stdin, so they are not in the list of processes.
s3() { printf 'user = "%s:%s"\n' "$ACCESS" "$SECRET" | curl -sS -m 30 -K - --aws-sigv4 "aws:amz:$REGION:s3" -o "$BODY" -w '%{http_code}' "$@"; }
reason() { sed -n 's/.*<Code>\([^<]*\)<.*/\1/p' "$BODY" | head -1; }

status=$(s3 "$URL/")
case "$status $(reason)" in
  "200 "*) echo "The bucket $BUCKET is already there." ;;
  "404 NoSuchBucket")
    echo "Creates the private bucket $BUCKET in Nuremberg."
    echo "Hetzner Object Storage is PAID: 6.49 EUR a month without VAT on 2026-12-24, see hetzner.com/storage/object-storage."
    read -rp "Create it? Type yes: " answer
    [[ $answer == yes ]] || stop "nothing was created"
    status=$(s3 -X PUT "$URL/")
    [[ $status == 200 ]] || stop "Hetzner answered $status $(reason)"
    ;;
  *InvalidAccessKeyId | *SignatureDoesNotMatch) stop "Hetzner does not accept the keys ($(reason)). New keys can need a minute." ;;
  *) stop "Hetzner answered $status $(reason). If the name is taken, run: bash deploy/setup-pictures.sh another-name" ;;
esac

echo "Tries it out..."
KEY="setup-check-$RANDOM$RANDOM.txt"
for attempt in 1 2 3 4 5 6; do # a new bucket can need some seconds
  status=$(s3 -X PUT --data-binary "hello" "$URL/$KEY")
  [[ $status == 200 ]] && break
  [[ $attempt == 6 ]] && stop "cannot store a file: $status $(reason)"
  sleep 5
done
[[ $(s3 "$URL/$KEY") == 200 && $(cat "$BODY") == hello ]] || stop "cannot read the file back: $(reason)"
open=$(curl -sS -m 30 -o /dev/null -w '%{http_code}' "$URL/$KEY")
status=$(s3 -X DELETE "$URL/$KEY")
[[ $status == 204 || $status == 200 ]] || stop "cannot delete a file: $status $(reason)"
[[ $open == 403 ]] || stop "the bucket is open to everyone (status $open). Make it private in the console and run this again."
echo "The bucket works and is private."

printf %s "$ACCESS" | gh secret set HETZNER_OBJECT_STORAGE_ACCESS_KEY -R "$REPO"
printf %s "$SECRET" | gh secret set HETZNER_OBJECT_STORAGE_SECRET_KEY -R "$REPO"
gh variable set HETZNER_OBJECT_STORAGE_BUCKET_AVATARS -R "$REPO" --body "$BUCKET"
gh workflow run deploy.yml -R "$REPO" --ref main
echo "Done. The deploy has started; in a few minutes \"Pictures\" appears in \"Manage the league\"."
