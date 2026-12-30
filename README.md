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

## Getting started

These steps run DeskRoute on your own computer. A setup for a production server isn't ready yet, and DeskRoute can still change a lot before version 1.0.

You need:

- [Node.js 24](https://nodejs.org), [pnpm](https://pnpm.io/installation) and [Docker](https://www.docker.com). On Windows, run these steps inside [WSL](https://learn.microsoft.com/windows/wsl/install)
- Somebody to run the speech and AI models: either a [LiveKit Cloud](https://cloud.livekit.io) project, or a key for [Deepgram](https://console.deepgram.com) and one for a language model, such as [OpenRouter](https://openrouter.ai/settings/keys)
- A Google OAuth client, to book into Google Calendar

Storage that speaks S3, such as [Cloudflare R2](https://developers.cloudflare.com/r2/), is needed only to record calls.

### 1. Install

```bash
git clone https://github.com/PrabhatMattoo/DeskRoute.git
cd DeskRoute
pnpm install
cp .env.example .env
```

`.env` holds every setting, grouped by service. DeskRoute fills in its own secrets the first time it runs. Keep them safe with your database, because the saved Google access and your AI providers' keys can only be read with them.

### 2. Choose your LiveKit

LiveKit carries the calls. Leave its lines in `.env` blank, and DeskRoute runs a LiveKit server on your computer, which is all you need to talk to your agent from the browser.

To use LiveKit Cloud and its AI models instead, copy your project's URL, API key and secret into `.env`. To answer phone calls, copy the **SIP URI** from the project's settings into `LIVEKIT_SIP_URI` as well. Once DeskRoute is running, add your number in the dashboard, and give your phone provider the SIP address you get there.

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

This starts Postgres, your LiveKit server, the API, the agent and the dashboard. Once it is up, the API prints a **setup link**. Open it and create your account. The link makes sure that nobody else can claim a new install, and sign-up closes behind you.

Set up your business, connect your AI providers under **Integrations** if you left LiveKit blank, and connect your calendar. Then you can talk to your agent from the browser. The test is saved, marked as one and left out of your figures, and an appointment you book in it is real.

Keep your password somewhere safe, because DeskRoute has no way to reset it.

## Built with

TypeScript throughout: [LiveKit Agents](https://docs.livekit.io/agents/) for the voice, Hono and Postgres for the API, and React for the dashboard. The code is in `apps/voice`, `apps/api` and `apps/web`.

`pnpm test` runs the tests, once `pnpm db:up` has started Postgres.

## License

[AGPL-3.0](LICENSE) © 2026 Prabhat Mattoo

You can host it freely. If you change it and offer it to others over a network, section 13 asks you to give them your source.
