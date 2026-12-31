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

A customer dials your number and LiveKit passes the call to the agent. The agent asks the API whose number it is, and gets back that business's services, hours and answers. It can reply to most questions straight away.

When the caller wants to book, the API works out which times are really free and the agent offers up to three. It takes a name, checks the time again, and writes the appointment into the calendar. After the call, it saves the transcript and a summary.

## Self-hosting

Run DeskRoute on your own computer to try it out, or on a server to answer real calls. You need a key for AI models, and on a Mac you also need [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/).

On Linux, or in WSL on Windows:

```bash
curl -fsSL https://github.com/PrabhatMattoo/DeskRoute/releases/latest/download/install.sh | sudo sh
```

On a Mac, run the same command with `sh` in place of `sudo sh`.

**[Read the self-hosting guide](SELFHOST.md)** for the requirements, Google Calendar, phone numbers, updates and backups.

## Develop

To work on DeskRoute on your own computer, you need [Node.js 24](https://nodejs.org), [pnpm](https://pnpm.io/installation) and [Docker](https://www.docker.com). On Windows, run these steps inside [WSL](https://learn.microsoft.com/windows/wsl/install).

```bash
git clone https://github.com/PrabhatMattoo/DeskRoute.git
cd DeskRoute
pnpm install
cp .env.example .env
pnpm dev
```

`pnpm dev` starts Postgres, a LiveKit server, the API, the agent and the dashboard. Open the setup link that the API prints.

Every setting in `.env` can stay blank. To connect Google Calendar, follow [the same steps as on a server](SELFHOST.md#google-calendar), with `http://localhost:5173/api/auth/callback/google` as the redirect URI.

To run the tests:

```bash
pnpm db:up
pnpm test
```

## Built with

TypeScript throughout: [LiveKit Agents](https://docs.livekit.io/agents/) for the voice, Hono and Postgres for the API, and React for the dashboard. The code is in `apps/voice`, `apps/api` and `apps/web`.

## License

[AGPL-3.0](LICENSE) © 2026 Prabhat Mattoo

You can host it freely. If you change it and offer it to others over a network, section 13 asks you to give them your source.
