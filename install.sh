#!/bin/sh
# Installs DeskRoute on a server, updates it, and applies a changed .env. Running it again is always safe.
set -eu

IMAGE=ghcr.io/prabhatmattoo/deskroute
SOURCE=https://github.com/PrabhatMattoo/DeskRoute
FOLDER=/opt/deskroute

say() {
  printf '\n%s\n' "$1"
}

fail() {
  printf '\n%s\n' "$1" >&2
  exit 1
}

# The script itself may be arriving through a pipe, so the answers come from the terminal.
ask() {
  printf '%s ' "$1" > /dev/tty
  IFS= read -r answer < /dev/tty
}

value_of() {
  if [ -f .env ]; then sed -n "s/^$1=//p" .env | tail -n 1; fi
}

apt() {
  DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 apt-get -qq -o DPkg::Lock::Timeout=600 "$@" > /dev/null
}

# The steps of https://docs.docker.com/engine/install/ubuntu/, which are the same for Debian.
install_docker() {
  . /etc/os-release
  case $ID in
    ubuntu | debian) ;;
    *) fail "Install Docker first, then run this again: https://docs.docker.com/engine/install/" ;;
  esac
  say "Installing Docker"
  # A new server is still updating itself, and refuses to install anything until it is done.
  if command -v cloud-init > /dev/null; then cloud-init status --wait > /dev/null || true; fi
  apt update
  apt install ca-certificates curl
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources << EOF
Types: deb
URIs: https://download.docker.com/linux/$ID
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt update
  apt install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

# The files come out of the image, so they always belong to the version that runs.
download() {
  say "Downloading DeskRoute"
  version=$(value_of DESKROUTE_VERSION)
  docker pull --quiet "$IMAGE:${version:-latest}" > /dev/null
  container=$(docker create "$IMAGE:${version:-latest}")
  for file in compose.yaml .env.example prepare-env.sh; do
    docker cp --quiet "$container:/app/$file" "$file"
  done
  docker rm "$container" > /dev/null
}

ask_address() {
  while true; do
    ask "Which address will people open, such as desk.example.com?"
    host=$(printf %s "$answer" | sed -E 's|^https?://||; s|/$||')
    if printf %s "$host" | grep -Eqx '[0-9]+(\.[0-9]+){3}'; then
      PUBLIC_URL=http://$host
      say "An IP address is enough for a look around. A browser won't let you talk to your agent there, and Google Calendar can't be connected. Both need a domain."
      return
    fi
    if printf %s "$host" | grep -Eqx '[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+'; then
      PUBLIC_URL=https://$host
      return
    fi
    say "That isn't an address. Write it like desk.example.com, without a port or a path."
  done
}

ask_livekit() {
  say "LiveKit carries the calls. DeskRoute can run a server of it here, or use your project at LiveKit Cloud."
  ask "Use LiveKit Cloud? [y/N]"
  case $answer in [Yy]*) ;; *) return ;; esac
  say "Copy these from your project's settings."
  ask "URL, such as wss://my-project.livekit.cloud:" && LIVEKIT_URL=$answer
  ask "API key:" && LIVEKIT_API_KEY=$answer
  ask "API secret:" && LIVEKIT_API_SECRET=$answer
  ask "SIP URI, or nothing if you won't connect a phone number:" && LIVEKIT_SIP_URI=$answer
}

# The file gets its name last, so an install that is broken off here asks again.
make_settings() {
  (: < /dev/tty) 2> /dev/null || fail "Run this in a terminal, since it has questions for you."
  LIVEKIT_URL='' LIVEKIT_API_KEY='' LIVEKIT_API_SECRET='' LIVEKIT_SIP_URI=''
  ask_address
  ask_livekit
  cp .env.example .env.new
  # Given to this one command, since Docker Compose would take an exported one over the file.
  PUBLIC_URL=$PUBLIC_URL LIVEKIT_URL=$LIVEKIT_URL LIVEKIT_SIP_URI=$LIVEKIT_SIP_URI \
    LIVEKIT_API_KEY=$LIVEKIT_API_KEY LIVEKIT_API_SECRET=$LIVEKIT_API_SECRET \
    sh prepare-env.sh .env.new PUBLIC_URL LIVEKIT_URL LIVEKIT_API_KEY LIVEKIT_API_SECRET LIVEKIT_SIP_URI
  mv .env.new .env
}

# LiveKit never offers a call again that found no agent, so the new one starts before the old one stops.
start() {
  docker compose config --quiet || fail "DeskRoute can't start with these settings. Check $FOLDER/.env, and that Docker is up to date."
  old=$(docker compose ps --quiet voice)
  if [ -z "$old" ]; then
    say "Starting DeskRoute"
    docker compose up --detach --wait --remove-orphans || fail_to_start
    return
  fi
  say "Updating DeskRoute. Calls under way are finished first, which can take a while."
  # Before anything is replaced, so that one that fails changes nothing.
  docker compose run --rm migrate || fail_to_start
  # shellcheck disable=SC2046 # One word for each service.
  docker compose up --detach --wait $(docker compose config --services | grep -vx voice) || fail_to_start
  if ! docker compose up --detach --wait --no-deps --no-recreate --scale voice=2 voice; then
    for new in $(docker compose ps --all --quiet voice | grep -vxF "$old"); do
      docker logs --tail 20 "$new"
      docker rm --force "$new" > /dev/null
    done
    fail_to_start
  fi
  docker compose up --detach --wait --remove-orphans || fail_to_start
}

fail_to_start() {
  fail "DeskRoute didn't start. See why with: cd $FOLDER && docker compose logs --tail 50"
}

say_where() {
  url=$(value_of PUBLIC_URL)
  tries=0
  until curl -fsS --max-time 5 "$url/api/health" > /dev/null 2>&1; do
    tries=$((tries + 1))
    if [ "$tries" -eq 20 ]; then
      say "DeskRoute is running, but $url doesn't answer yet. Check that its DNS points to this server, and that ports 80 and 443 are open."
      break
    fi
    sleep 3
  done
  if docker compose exec -T api node -e 'fetch("http://localhost:8090/api/sign-in").then((res) => res.text()).then(console.log)' | grep -q '"registrationOpen":true'; then
    say "DeskRoute is ready. Create your account with this link, and keep it to yourself until then:"
    docker compose logs --no-log-prefix api | grep -o "$url/sign-in#setup=[^\"]*" | tail -n 1
  else
    say "DeskRoute is ready at $url"
  fi
}

# In a function, so that a download that breaks off runs nothing.
main() {
  [ "$(id -u)" -eq 0 ] || fail "Run this as root, for example with sudo."
  if ! command -v docker > /dev/null; then install_docker; fi
  docker compose version > /dev/null 2>&1 || fail "Docker is here without Compose. Add it first: https://docs.docker.com/compose/install/linux/"

  mkdir -p "$FOLDER"
  chmod 700 "$FOLDER"
  cd "$FOLDER"
  download
  if [ -f .env ]; then sh prepare-env.sh; else make_settings; fi
  start
  docker image prune --force --filter "label=org.opencontainers.image.source=$SOURCE" > /dev/null
  say_where
}

main
