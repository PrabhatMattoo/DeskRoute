#!/bin/sh
# Installs DeskRoute on a server or your own computer, updates it, and applies a changed .env. Running it again is always safe.
set -eu

IMAGE=ghcr.io/prabhatmattoo/deskroute
# A release names itself here, so the script, the image and the files in it are one version.
DESKROUTE_VERSION=latest
SOURCE=https://github.com/PrabhatMattoo/DeskRoute
PORT=9797

say() {
  printf '\n%s\n' "$1"
}

finished() {
  printf '✓ %s\n' "$1"
}

fail() {
  printf '\n✗ %s\n' "$1" >&2
  exit 1
}

# The script itself may be arriving through a pipe, so the questions and the answers use the terminal.
ask() {
  printf '%s ' "$1" > /dev/tty
  IFS= read -r answer < /dev/tty || fail "The installation was stopped. Nothing was started."
}

# Asks until the answer matches the pattern, and says what is wrong with one that doesn't.
ask_for() {
  while ask "$1" && ! printf '%s\n' "$answer" | grep -Eqx "$2"; do
    printf '%s\n' "$3" > /dev/tty
  done
}

value_of() {
  if [ -f .env ]; then sed -n "s/^$1=//p" .env | tail -n 1; fi
}

apt() {
  DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 apt-get -qq -o DPkg::Lock::Timeout=600 "$@" > /dev/null
}

# The steps of https://docs.docker.com/engine/install/ubuntu/, which are the same for Debian.
install_docker() {
  if [ "$SYSTEM" = Darwin ]; then
    fail "Docker isn't installed. Install Docker Desktop and run the command again: https://docs.docker.com/desktop/setup/install/mac-install/"
  fi
  # shellcheck disable=SC1091 # It is on the machine that gets installed.
  . /etc/os-release
  case $ID in
    ubuntu | debian) ;;
    *) fail "Docker isn't installed. Install Docker and run the command again: https://docs.docker.com/engine/install/" ;;
  esac
  say "Installing Docker"
  # A new server is still updating itself, and refuses to install anything until it is done.
  if command -v cloud-init > /dev/null; then cloud-init status --wait > /dev/null || true; fi
  add_docker || fail "Docker couldn't be installed. The reason is printed above."
  finished "Installed Docker"
}

# Joined, since a command that fails inside a condition stops nothing by itself.
add_docker() {
  apt update &&
    apt install ca-certificates curl &&
    install -m 0755 -d /etc/apt/keyrings &&
    curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc &&
    chmod a+r /etc/apt/keyrings/docker.asc &&
    cat > /etc/apt/sources.list.d/docker.sources << EOF &&
Types: deb
URIs: https://download.docker.com/linux/$ID
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
    apt update &&
    apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

# The files come out of the image, so they always belong to the version that runs.
download() {
  say "Downloading DeskRoute"
  docker pull --quiet "$IMAGE:$DESKROUTE_VERSION" > /dev/null ||
    fail "DeskRoute couldn't be downloaded. Check the internet connection and run the command again."
  container=$(docker create "$IMAGE:$DESKROUTE_VERSION")
  for file in compose.yaml compose.local.yaml .env.example prepare-env.sh; do
    docker cp --quiet "$container:/app/$file" "$file"
  done
  docker rm "$container" > /dev/null
  finished "Downloaded DeskRoute"
}

# curl answers 7 when nothing listens there.
is_taken() {
  code=0
  curl -s -o /dev/null --max-time 2 "http://localhost:$1" || code=$?
  [ "$code" -ne 7 ]
}

ask_address() {
  say "Select where DeskRoute will run:
  1. This computer, to try DeskRoute out
  2. A server with a domain, to answer calls"
  ask_for "1 or 2:" "[12]" "Enter 1 or 2."
  if [ "$answer" = 1 ]; then
    while is_taken "$PORT"; do
      say "Port $PORT is used by another program."
      ask_for "Another port:" "[1-9][0-9]{3,4}" "Enter a port number, such as 9798."
      PORT=$answer
    done
    PUBLIC_URL=http://localhost:$PORT
    return
  fi
  ask_for "Domain, such as desk.example.com:" "(https://)?([A-Za-z0-9-]+\.)+[A-Za-z][A-Za-z0-9-]*/?" \
    "Enter a domain without a port or a path, such as desk.example.com. An IP address isn't enough, because browsers allow the microphone only on a domain with HTTPS."
  domain=${answer#https://}
  PUBLIC_URL=https://${domain%/}
}

ask_livekit() {
  case $PUBLIC_URL in
    http://localhost:*) here="This computer, without an account. You talk to your agent in the browser. Phone calls don't arrive, because a home router blocks them." ;;
    *) here="This server, without an account" ;;
  esac
  say "LiveKit carries the calls. Select where LiveKit will run:
  1. $here
  2. LiveKit Cloud, with your LiveKit account. Phone calls work on a server and on a computer at home."
  ask_for "1 or 2:" "[12]" "Enter 1 or 2."
  if [ "$answer" = 1 ]; then return; fi
  say "Copy these values from your project's settings at https://cloud.livekit.io"
  ask_for "URL:" "wss://[^[:space:]]+" "Enter the URL that starts with wss://, such as wss://my-project.livekit.cloud."
  LIVEKIT_URL=$answer
  ask_for "API key:" "[^[:space:]]+" "Enter the API key without spaces."
  LIVEKIT_API_KEY=$answer
  ask_for "API secret:" "[^[:space:]]+" "Enter the API secret without spaces."
  LIVEKIT_API_SECRET=$answer
  ask_for "SIP URI (leave blank for no phone calls):" "(sip:[^;[:space:]]+)?" "Enter the SIP URI that starts with sip:, such as sip:my-project.sip.livekit.cloud."
  LIVEKIT_SIP_URI=$answer
}

# The file gets its name last, so an install that is broken off here asks again.
make_settings() {
  (: < /dev/tty) 2> /dev/null || fail "The installation needs answers from you. Run the command in a terminal."
  LIVEKIT_URL='' LIVEKIT_API_KEY='' LIVEKIT_API_SECRET='' LIVEKIT_SIP_URI=''
  ask_address
  ask_livekit
  cp .env.example .env.new
  # Given to this one command, since Docker Compose would take an exported one over the file.
  DESKROUTE_VERSION=$DESKROUTE_VERSION PUBLIC_URL=$PUBLIC_URL LIVEKIT_URL=$LIVEKIT_URL LIVEKIT_SIP_URI=$LIVEKIT_SIP_URI \
    LIVEKIT_API_KEY=$LIVEKIT_API_KEY LIVEKIT_API_SECRET=$LIVEKIT_API_SECRET \
    sh prepare-env.sh .env.new DESKROUTE_VERSION PUBLIC_URL LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET LIVEKIT_SIP_URI > /dev/null
  mv .env.new .env
}

# LiveKit never offers a call again that found no agent, so the new one starts before the old one stops.
start() {
  docker compose config --quiet || fail "The settings can't be used. Correct $FOLDER/.env and run the command again."
  old=$(docker compose ps --quiet voice)
  if [ -z "$old" ]; then
    say "Starting DeskRoute"
    docker compose up --detach --wait --remove-orphans || fail_to_start
    finished "Started DeskRoute"
    return
  fi
  say "Updating DeskRoute. Calls under way are finished first, which takes up to 16 minutes."
  # Before anything is replaced, so that one that fails changes nothing.
  docker compose run --rm migrate ||
    fail "DeskRoute couldn't be updated. The version you had keeps running. The reason is printed above."
  # shellcheck disable=SC2046 # One word for each service.
  docker compose up --detach --wait $(docker compose config --services | grep -vx voice) || fail_to_start
  if ! docker compose up --detach --wait --no-deps --no-recreate --scale voice=2 voice; then
    for new in $(docker compose ps --all --quiet voice | grep -vxF "$old"); do
      docker logs --tail 20 "$new"
      docker rm --force "$new" > /dev/null
    done
    fail "The new agent couldn't start. The agent you had keeps answering calls. The reason is printed above."
  fi
  docker compose up --detach --wait --remove-orphans || fail_to_start
  finished "Updated DeskRoute"
}

fail_to_start() {
  fail "DeskRoute couldn't start. To see the reason, run
cd $FOLDER && $DOCKER compose logs --tail 50"
}

in_api() {
  docker compose exec -T api node -e "$1"
}

say_where() {
  url=$(value_of PUBLIC_URL)
  tries=0
  until curl -fsS --max-time 5 "$url/api/health" > /dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -eq 20 ]; then
      printf '\n! %s\n' "$url doesn't answer yet. Check that the domain points to this server, and that ports 80 and 443 are open." >&2
      break
    fi
    sleep 3
  done
  if in_api 'fetch("http://localhost:8090/api/sign-in").then((res) => res.text()).then(console.log)' | grep -q '"registrationOpen":true'; then
    say "To create your account, open this link. Until then, keep the link to yourself:"
    in_api 'import("./src/setup-link.ts").then(({ setupLink }) => console.log(setupLink))'
  else
    say "Open DeskRoute at $url"
  fi
}

# In a function, so that a download that breaks off runs nothing.
main() {
  SYSTEM=$(uname)
  if [ "$SYSTEM" = Darwin ]; then
    [ "$(id -u)" -ne 0 ] || fail "On a Mac, run the command without sudo."
    FOLDER=$HOME/deskroute DOCKER=docker
  else
    [ "$(id -u)" -eq 0 ] || fail "DeskRoute needs administrator rights to install. Run the command with sudo."
    FOLDER=/opt/deskroute DOCKER="sudo docker"
  fi
  if ! command -v docker > /dev/null; then install_docker; fi
  docker info > /dev/null 2>&1 || fail "Docker isn't running. Start Docker and run the command again."
  docker compose version > /dev/null 2>&1 ||
    fail "Docker Compose isn't installed. Install Docker Compose and run the command again: https://docs.docker.com/compose/install/linux/"

  mkdir -p "$FOLDER"
  chmod 700 "$FOLDER"
  cd "$FOLDER"
  download
  if [ -f .env ]; then
    DESKROUTE_VERSION=$DESKROUTE_VERSION sh prepare-env.sh .env DESKROUTE_VERSION > /dev/null
  else
    make_settings
  fi
  start
  docker image prune --all --force --filter "label=org.opencontainers.image.source=$SOURCE" > /dev/null
  say_where
}

main
