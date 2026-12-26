# DeskRoute

**An open-source AI receptionist that you host yourself.**

DeskRoute answers your business's phone. It tells callers your prices and opening hours, books appointments into your Google Calendar, and passes on any question it can't answer. You run it, and the data stays in your own database.

<img src="screenshots/dashboard.png" alt="The dashboard's home page: calls answered, appointments booked and recent calls" width="780">

## What it does

- **Answers real phone calls** on a number from any provider with SIP trunks, such as Twilio or Telnyx, or in your browser when you want to try it.
- **Books, moves and cancels appointments** from your opening hours, each service's length and what is already in your calendar. The database itself refuses two bookings for the same time.
- **Follows your calendar.** Move or delete a booking in Google Calendar and DeskRoute does the same within a minute.
- **Asks you when it doesn't know.** Answer a question once in the dashboard, and the agent can answer it on every later call.
- **Says it is an AI** at the start of every call, and says when the call is recorded.
- **Keeps a record** of each call: the transcript, a summary, and the audio if you turn recording on. Calls are deleted after 90 days, or whenever you set.

## How a call works

A customer dials your number and LiveKit passes the call to the agent. The agent asks the API whose number it is, and gets back that business's services, hours and answers, so it can reply to most questions straight away.

When the caller wants to book, the API works out which times are really free and the agent offers up to three. It takes a name, checks the time again, and writes the appointment into the calendar. After the call, the transcript and a summary appear in the dashboard.

<img src="screenshots/call-details.png" alt="One call in the dashboard, with its transcript" width="780">

## Getting started

These steps run DeskRoute on your own computer. A setup for a production server isn't ready yet, and DeskRoute can still change a lot before version 1.0.

You need:

- [Node.js 24](https://nodejs.org), [pnpm](https://pnpm.io/installation) and [Docker](https://www.docker.com). On Windows, run these steps inside [WSL](https://learn.microsoft.com/windows/wsl/install)
- A [LiveKit Cloud](https://cloud.livekit.io) project, which carries the calls and runs the speech and AI models
- A Google OAuth client, to book into Google Calendar

Storage that speaks S3, such as [Cloudflare R2](https://developers.cloudflare.com/r2/), is needed only to record calls, and an [OpenRouter](https://openrouter.ai) key only to use a model LiveKit doesn't offer.

### 1. Install

```bash
git clone https://github.com/PrabhatMattoo/DeskRoute.git
cd DeskRoute
pnpm install
cp .env.example .env
```

`.env` holds every setting, grouped by service. DeskRoute fills in its own two secrets the first time it runs. Keep them safe with your database, because the saved Google access can only be read with them.

### 2. Set up LiveKit

Copy the project's URL, API key and secret into `.env`.

To answer phone calls, copy the **SIP URI** from the project's settings into `LIVEKIT_SIP_URI` as well. Once DeskRoute is running, add your number under **Integrations → Phone number**, and give your phone provider the SIP address it shows.

### 3. Set up Google

1. Create a project in the [Google Cloud console](https://console.cloud.google.com), and enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in it.
2. Under [Google Auth Platform](https://console.cloud.google.com/auth/overview), fill in the app's name and your email, and choose **External**.
3. Under **Audience**, press **Publish app**. An app left in Testing loses its access to your calendar after 7 days.
4. Under **Clients**, create a **Web application** and add this redirect URI: `http://localhost:5173/api/auth/callback/google`.
5. Copy the client ID and the secret into `.env`. Google shows the secret only once.

When you connect your calendar, Google warns that it hasn't verified the app. It is your own app, so choose **Advanced** and continue.

### 4. Run

```bash
pnpm dev
```

This starts Postgres, the API, the agent and the dashboard. Open http://localhost:5173 and create your account. The first person to sign up owns the install, and sign-up closes behind them.

Set up your business, connect your calendar under **Integrations**, and press **Test Agent** to talk to it. The test is saved, marked as one and left out of your figures, and an appointment you book in it is real.

If you lose your password, `pnpm reset-password` sets a new one.

## Built with

TypeScript throughout: [LiveKit Agents](https://docs.livekit.io/agents/) for the voice, Hono and Postgres for the API, and React for the dashboard. The code is in `apps/voice`, `apps/api` and `apps/web`.

`pnpm test` runs the tests, once `pnpm db:up` has started Postgres.

## License

[AGPL-3.0](LICENSE) © 2026 Prabhat Mattoo

You can host it freely. If you change it and offer it to others over a network, section 13 asks you to give them your source. The dashboard's **Source** link is there for that, so point it at your own fork.
