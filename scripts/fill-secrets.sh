#!/bin/sh
# Fills in the secrets that .env leaves blank. One already set is never changed, since saved data can only be read with it.
set -eu

file=${1:-.env}
if [ ! -f "$file" ]; then
  echo "There's no $file yet. Copy .env.example to $file and add your LiveKit values." >&2
  exit 1
fi
chmod 600 "$file"

for name in BETTER_AUTH_SECRET AGENT_API_KEY; do
  line="^[[:space:]]*(export[[:space:]]+)?$name[[:space:]]*="
  if grep -Eq "$line[[:space:]]*(\"[^\"]|'[^']|[^\"'#[:space:]])" "$file"; then continue; fi

  filled=$(mktemp "$file.XXXXXX")
  # Through the environment, since every user of the machine can read a command's arguments.
  LINE=$line NAME=$name VALUE=$(od -An -tx1 -N32 /dev/urandom | tr -d ' \n') awk '
    !done && $0 ~ ENVIRON["LINE"] { print ENVIRON["NAME"] "=" ENVIRON["VALUE"]; done = 1; next }
    { print }
    END { if (!done) print ENVIRON["NAME"] "=" ENVIRON["VALUE"] }
  ' "$file" > "$filled"
  mv "$filled" "$file"
  echo "Filled in $name"
done
