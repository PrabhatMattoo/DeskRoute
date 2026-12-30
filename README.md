# DeskRoute

**An open-source AI receptionist that you host yourself.**

DeskRoute answers your business's phone. It tells callers your prices and opening hours, books appointments into your Google Calendar, and passes on any question it can't answer. You run it, and the data stays in your own database.

<img src="screenshots/dashboard.png" alt="The home page: calls answered, appointments booked and recent calls" width="780">

## What it does

- **Answers real phone calls** on a number from any provider with SIP trunks, such as Twilio or Telnyx, or in your browser when you want to try it.
- **Books, moves and cancels appointments** from your opening hours, each service's length and what is already in your calendar. The database itself refuses two bookings for the same time.
- **Follows your calendar.** Move or delete a booking in Google Calendar and DeskRoute does the same within a minute.
- **Asks you when it doesn't know.** Answer a question once, and the agent can answer it on every later call.
- **Says it is an AI** at the start of every call, and says when the call is recorded.
- **Keeps a record** of each call: the transcript, a summary, and the audio if you turn recording on. Calls are deleted after 90 days, or whenever you set.

## How a call works

A customer dials your number and LiveKit passes the call to the agent. The agent asks the API whose number it is, and gets back that business's services, hours and answers, so it can reply to most questions straight away.

When the caller wants to book, the API works out which times are really free and the agent offers up to three. It takes a name, checks the time again, and writes the appointment into the calendar. After the call, it saves the transcript and a summary.

## Install it on a server

You need:

- A server with Ubuntu or Debian. 2 CPUs and 4 GB of memory carry two calls at once, and 4 CPUs and 8 GB carry four. Rent it near your callers, since distance is something they hear.
- A domain that points to it, such as `desk.example.com`. Browsers allow a microphone and Google allows its sign-in only over HTTPS, and DeskRoute gets the certificate by itself.
- A key for [Deepgram](https://console.deepgram.com), and one for a language model, such as [OpenRouter](https://openrouter.ai/settings/keys).

Open these ports in your provider's firewall, if it has one:

| Port | For |
|---|---|
| 80, 443 TCP and 443 UDP | The dashboard |
| 7881 TCP, 7882 UDP | Sound to and from a browser |
| 5060 TCP and UDP, 10000 to 10039 UDP | Phone calls |

Then run this on the server:

```bash
curl -fsSL https://raw.githubusercontent.com/PrabhatMattoo/DeskRoute/main/install.sh | sudo sh
```

It installs Docker if it's missing, asks for your address, and starts everything. At the end it prints a **setup link**. Open it, create your account, and add your two keys under **Integrations**. You can talk to your agent from the browser straight away.

Keep your password somewhere safe, because DeskRoute has no way to reset it.

### Your own LiveKit or theirs

[LiveKit](https://livekit.com) carries the calls. The installer runs a server of it beside DeskRoute, so you need no account. If you'd rather use [LiveKit Cloud](https://cloud.livekit.io), say so when it asks. Their cloud also runs AI models, so you need no other keys, and it filters noise out of phone calls. To take phone calls with it, give the installer the **SIP URI** from your project's settings as well. Its free plan stops taking calls once the month's allowance is used up.

### Settings

They are in `/opt/deskroute/.env`, each group with a note. After a change, run the install command again.

**Google Calendar**, to take bookings:

1. Create a project in the [Google Cloud console](https://console.cloud.google.com), and enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in it.
2. Under [Google Auth Platform](https://console.cloud.google.com/auth/overview), fill in the app's name and your email, and choose **External**.
3. Under **Audience**, press **Publish app**. An app left in Testing loses its access to your calendar after 7 days.
4. Under **Clients**, create a **Web application** and add this redirect URI, with your own domain: `https://desk.example.com/api/auth/callback/google`.
5. Copy the client ID and the secret into `.env`. Google shows the secret only once.

When you connect your calendar in the dashboard, Google warns that it hasn't verified the app. It is your own app, so choose **Advanced** and continue.

**Recordings** need storage that speaks S3, such as [Cloudflare R2](https://developers.cloudflare.com/r2/). Fill in the `S3_` lines, then turn recording on under **Settings → Agent**. On your own LiveKit this adds a container of about 1.2 GB. LiveKit Cloud's free plan includes 60 minutes of recording a month, after which new recordings fail.

### Connect a phone number

Any provider with SIP trunks works. In DeskRoute, open **Integrations → Phone number**, add your number, and copy the **SIP address** it shows. Then, at your provider:

- **Twilio:** under **Elastic SIP Trunking**, create a trunk. Add the address as an **Origination URI**, and add your number to the trunk.
- **Telnyx:** under **Voice → SIP Trunking**, create a connection of the type **FQDN** with the host from the address, port `5060` and TCP. Set both number formats to `+E.164`, and assign your number to it.

On your own LiveKit, DeskRoute also asks for your **provider's addresses**. Your server is on the internet, and this keeps everybody but your provider from sending it calls.

- [Twilio](https://www.twilio.com/docs/sip-trunking/ip-addresses): `54.172.60.0/30, 54.244.51.0/30, 54.171.127.192/30, 35.156.191.128/30, 54.65.63.192/30, 54.169.127.128/30, 54.252.254.64/30, 177.71.206.192/30`
- [Telnyx](https://sip.telnyx.com), in the United States: `192.76.120.10, 64.16.250.10`

On LiveKit Cloud, switch on **Secure Trunking** at Twilio, or TLS on port `5061` with SRTP at Telnyx, since calls are encrypted there.

Call the number, and the page says **In use**.

### Update

Run the install command again. The new version starts beside the old one, which finishes its calls first. If the update brings a new version of LiveKit itself, new calls aren't answered until the calls under way have ended, so pick a quiet hour.

### Back up

Two things are worth keeping: the database, and `.env`, without which the saved keys in it can't be read.

```bash
cd /opt/deskroute
sudo docker compose exec -T postgres pg_dump -U deskroute -Fc deskroute > deskroute.dump
sudo cat .env > deskroute.env
```

To restore them on a new server, put the settings in place, install, and load the database:

```bash
sudo mkdir -p /opt/deskroute && sudo cp deskroute.env /opt/deskroute/.env
curl -fsSL https://raw.githubusercontent.com/PrabhatMattoo/DeskRoute/main/install.sh | sudo sh
cd /opt/deskroute
sudo docker compose stop api voice
sudo docker compose exec -T postgres dropdb -U postgres deskroute
sudo docker compose exec -T postgres createdb -U postgres -O deskroute deskroute
sudo docker compose exec -T postgres pg_restore -U deskroute -d deskroute < ~/deskroute.dump
sudo docker compose start api voice
```

### A proxy or a Postgres of your own

For a Postgres of your own, set `DATABASE_URL` in `.env`, and the bundled one stays off.

To put your own proxy in front, create `/opt/deskroute/compose.override.yaml`, which Docker Compose reads beside `compose.yaml`:

```yaml
services:
  caddy:
    profiles: [off]
  api:
    ports: ["127.0.0.1:8090:8090"]
  livekit:
    ports: ["127.0.0.1:7880:7880"]
```

Send `/rtc` to port 7880 with WebSockets, refuse `/api/agent`, and send the rest to port 8090.

## Run it from the source

For working on DeskRoute itself, on your own computer. You need [Node.js 24](https://nodejs.org), [pnpm](https://pnpm.io/installation) and [Docker](https://www.docker.com). On Windows, run these steps inside [WSL](https://learn.microsoft.com/windows/wsl/install).

```bash
git clone https://github.com/PrabhatMattoo/DeskRoute.git
cd DeskRoute
pnpm install
cp .env.example .env
pnpm dev
```

This starts Postgres, a LiveKit server, the API, the agent and the dashboard. Open the setup link that the API prints. `.env` works as on a server, and everything in it can stay blank. Google's redirect URI here is `http://localhost:5173/api/auth/callback/google`.

## Built with

TypeScript throughout: [LiveKit Agents](https://docs.livekit.io/agents/) for the voice, Hono and Postgres for the API, and React for the dashboard. The code is in `apps/voice`, `apps/api` and `apps/web`.

`pnpm test` runs the tests, once `pnpm db:up` has started Postgres.

## License

[AGPL-3.0](LICENSE) © 2026 Prabhat Mattoo

You can host it freely. If you change it and offer it to others over a network, section 13 asks you to give them your source.
