#!/bin/sh
# Fills in what .env leaves blank, and saves the settings named after the file from the environment.
set -eu

file=${1:-.env}
[ $# -eq 0 ] || shift
if [ ! -f "$file" ]; then
  echo "There's no $file yet. Copy .env.example to $file." >&2
  exit 1
fi
chmod 600 "$file"

line_of() {
  echo "^[[:space:]]*(export[[:space:]]+)?$1[[:space:]]*="
}

is_set() {
  grep -Eq "$(line_of "$1")[[:space:]]*(\"[^\"]|'[^']|[^\"'#[:space:]])" "$file"
}

write_setting() {
  written=$(mktemp "$file.XXXXXX")
  # Through the environment, since every user of the machine can read a command's arguments.
  LINE=$(line_of "$1") NAME=$1 VALUE=$2 awk '
    !done && $0 ~ ENVIRON["LINE"] { print ENVIRON["NAME"] "=" ENVIRON["VALUE"]; done = 1; next }
    { print }
    END { if (!done) print ENVIRON["NAME"] "=" ENVIRON["VALUE"] }
  ' "$file" > "$written"
  mv "$written" "$file"
}

remove_setting() {
  kept=$(mktemp "$file.XXXXXX")
  grep -Ev "$(line_of "$1")" "$file" > "$kept" || true
  mv "$kept" "$file"
}

# One already set is never changed, since saved data can only be read with it.
fill_secret() {
  if is_set "$1"; then return; fi
  write_setting "$1" "$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n')"
  echo "Filled in $1"
}

for name in "$@"; do write_setting "$name" "$(printenv "$name")"; done

fill_secret BETTER_AUTH_SECRET
fill_secret AGENT_API_KEY
fill_secret DATABASE_PASSWORD

# On your own computer DeskRoute opens to that computer alone, and no phone provider can reach it.
port=$(sed -En "s/$(line_of PUBLIC_URL)[[:space:]]*[\"']?http:\/\/localhost:([0-9]+).*/\2/p" "$file")
if [ -n "$port" ]; then
  write_setting COMPOSE_FILE compose.yaml:compose.local.yaml
  write_setting LOCAL_PORT "$port"
else
  # A blank COMPOSE_FILE stops Docker Compose, so the line goes.
  remove_setting COMPOSE_FILE
  remove_setting LOCAL_PORT
fi

# The parts of Compose this install needs, worked out each time so that nobody has to name them.
profiles=
if ! is_set DATABASE_URL; then profiles=database; fi
if ! is_set LIVEKIT_URL; then
  fill_secret LIVEKIT_API_KEY
  fill_secret LIVEKIT_API_SECRET
  profiles=$profiles,livekit
  if [ -z "$port" ]; then profiles=$profiles,phone; fi
  if is_set S3_ENDPOINT; then profiles=$profiles,recording; fi
fi
write_setting COMPOSE_PROFILES "${profiles#,}"
