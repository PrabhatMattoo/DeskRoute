# DeskRoute

DeskRoute is an AI receptionist for appointment-based local businesses. A customer rings a real US phone number, DeskRoute picks up, answers what it can from what you have told it, books appointments straight into Google Calendar, and hands you anything it could not deal with through an admin dashboard.

It is self-hosted and open source. You run it, you own the data, and one deployment can answer for one business or several. A business has its own hours, services, calendar and answers, and one agent that speaks for it on every number it has.

## How it works

Follow one call from the moment the phone rings.

A customer dials your number. LiveKit answers the SIP leg and hands the call to the agent, which asks the API who was dialled. The API finds the business by the number and answers with everything you have configured, and the agent builds its system prompt from that — your services and prices, your opening hours, the whole knowledge base — and starts talking. A fixed sentence telling the caller they are speaking to an AI plays first, mentioning recording only when recording is switched on, and your own greeting comes right after.

From there it is a conversation. Speech becomes text, the model replies, the reply becomes speech, and an audio turn detector works out when the caller has actually finished rather than just paused. Most questions never need a tool call: pricing, hours and knowledge-base answers are already in the prompt, so the agent just says them. When a caller wants to book, the agent asks what service and roughly when; the backend works out which slots genuinely exist from your hours and that service's length, and reads back two or three. The caller picks one, the agent takes their name, and the appointment is written into your calendar. A question the agent cannot answer is flagged for you instead of guessed at. When the call ends, the transcript is pulled out, a summary is written, and the record is closed.

## Features

- **Real phone calls.** Numbers come through LiveKit Phone Numbers, so there is no SIP trunk to stand up yourself.
- **Answers straight from context.** Services, pricing, business details and the entire knowledge base are baked into the system prompt when the call starts, so common questions need no tool call and no retrieval round trip.
- **A knowledge base that grows itself.** Every escalation you answer becomes a question-and-answer pair the agent reads on every later call, so it only has to ask you once.
- **Opening hours that hold up.** A weekly pattern with lunch closures and days you are shut, plus one-off dates for holidays. Your agent can answer "are you open Saturday?" without checking with you.
- **Services with real durations.** Each service has its own length, and optional setup and cleanup time that blocks your calendar without the caller ever hearing about it.
- **Booking that respects both the diary and the clock.** The agent offers only times you are open, long enough for the service booked, and free on your calendar. It re-checks the instant before it books, so a slot taken mid-conversation never becomes a double booking.
- **An AI disclosure on every call.** Callers are told they are speaking to an AI before anything else is said. The wording is fixed and the business cannot edit it. Whoever runs DeskRoute is responsible for meeting the rules on AI and call recording where they and their callers are.
- **Recording is your call.** Turn it off, or leave the `R2_*` variables unset, and nothing is stored. The disclosure stops claiming otherwise either way, and each call records which wording it played.
- **A name on every booking.** The agent asks who is coming when it books, never while a caller is only asking a question. The name lands on the calendar entry, the appointment and the caller's record for next time.
- **An escalation loop.** Questions the agent could not answer queue for you; the answer you give populates the knowledge base.
- **Recordings with transcript and summary.** A recorded call keeps its audio alongside the full transcript and an AI-written summary. The transcript and summary are kept whether or not the audio is.
- **Test your agent from the browser.** Talk to it live from the dashboard with no phone call. Nothing is recorded and no call is logged, but booking is real: a test session writes a genuine appointment and calendar event.
- **An admin dashboard.** The call log, a queue for answering escalations, a day-by-day view of what is booked, the knowledge base, and settings.
- **More than one business per install.** Everything about a business carries its id, so one install can hold several. The dashboard shows one of them for now.

## Screenshots

**Home** — how the phone did this month, and every call it took.
<img src="screenshots/dashboard.png" alt="Home - call stats and recent call history" width="780">

**A call** — what it was about in one line, then the whole transcript.
<img src="screenshots/call-details.png" alt="A call - summary and full transcript" width="780">

**Escalations** — what your agent could not answer. Answer it once, and it never has to ask again.
<img src="screenshots/escalation.png" alt="Escalations - questions the agent could not answer" width="780">

**Appointments** — a week strip that filters down to a single day.
<img src="screenshots/appointments.png" alt="Appointments - a week of bookings, filtered to a day" width="780">

**Knowledge** — search across the question-and-answer pairs the agent can handle on its own.
<img src="screenshots/knowledge.png" alt="Knowledge - searchable question and answer pairs" width="780">

**Settings** — one row per setting, with what it does on the left and the control on the right.
<img src="screenshots/settings.png" alt="Settings - services, phone number and Google Calendar" width="780">

## Tech stack

| Layer | Technology |
|---|---|
| API server | Hono (Node.js, ESM), typed end to end with the Hono RPC client |
| Database | Postgres 18 + Drizzle ORM |
| Auth | Better Auth, in your own database |
| Voice pipeline | LiveKit Agents SDK |
| STT | AssemblyAI universal-3-5-pro (LiveKit Inference) |
| LLM | LiveKit Inference by default; OpenRouter via `LLM_PROVIDER` |
| TTS | Cartesia Sonic 3.5 (LiveKit Inference) |
| Noise cancellation | Krisp telephony model, SIP calls only |
| Turn detection | LiveKit audio turn detector (`inference.TurnDetector`) |
| Telephony | LiveKit Phone Numbers |
| Calendar | Google Calendar API |
| Recordings | Cloudflare R2 |
| Frontend | React 19 + Vite + TypeScript |
| Validation and types | Zod schemas in the API, whose routes give the dashboard and the agent their types |
| UI | Tailwind v4 + shadcn/ui on Base UI primitives |
| Design tokens | A warm LCH ladder from one anchor and a contrast dial, with laws and contrast floors enforced by test |
| Data fetching | TanStack Query v5 |
| Tests | Vitest, with the same Docker Postgres |

## Getting started

### Prerequisites

- Node.js 24
- A [LiveKit Cloud](https://cloud.livekit.io) project with a US phone number purchased and a SIP dispatch rule configured
- A Google OAuth client, to book into Google Calendar and to sign in with Google. [Setting one up](#google) takes about five minutes
- A [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket, only if you want call recordings
- An [OpenRouter](https://openrouter.ai) API key, only when `LLM_PROVIDER=openrouter`
- [Docker](https://www.docker.com), for the development database

### Install

```bash
git clone https://github.com/PrabhatMattoo/DeskRoute.git
cd DeskRoute
pnpm install
```

This is a pnpm workspace. It holds three apps. `apps/api` owns the database, sign-in, Google and bookings. `apps/voice` is the agent, which holds the conversation and reaches everything else through the API. `apps/web` is the dashboard, which the API serves in production.

### Environment

Two of the apps have settings of their own. Copy `apps/api/.env.example` and `apps/voice/.env.example` to `.env` beside them and fill them in. Each file says what every setting is for.

The LiveKit settings and `AGENT_API_KEY` are the same in both. Everything else belongs to one side: the agent never holds the database password or the Google settings.

The dashboard needs no settings of its own.

### Google

1. Create a project in the [Google Cloud console](https://console.cloud.google.com), and enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in it.
2. Under [Google Auth Platform](https://console.cloud.google.com/auth/overview), fill in the app's name and your email, and choose **External**.
3. Under **Audience**, press **Publish app**. An app left in Testing loses its access to your calendar after 7 days.
4. Under **Clients**, create a **Web application** and add one authorized redirect URI: your `BETTER_AUTH_URL` followed by `/api/auth/callback/google`.
5. Copy the client ID and the secret into `apps/api/.env`. Google shows the secret only once.

Google warns that it hasn't verified the app when you connect. It is your own app, so choose **Advanced** and continue.

### Run

```bash
pnpm dev
```

That one command starts Postgres in Docker, applies the migrations, and runs the API, the LiveKit worker and the dashboard on your machine. The dashboard is at http://localhost:5173. The API and the dashboard reload when their code changes, and the worker needs a restart.

`pnpm test` runs every test against a database of its own in the same Postgres, so `pnpm db:up` has to have run. `pnpm db:generate` writes a new migration from schema changes.

Open the dashboard and create your account. The first person to sign up owns the install, and sign-up closes behind them. If you lose the password, `pnpm reset-password` sets a new one.

## Versioning

The version is in the root `package.json`, and it moves once for each stage of work. DeskRoute is still below `1.0.0`, so a new version may change anything.

## License

[AGPL-3.0](LICENSE) © 2026 Prabhat Mattoo

Self-host it freely. If you run a modified version as a network service, section 13 requires that its users can obtain the source of your changes. The dashboard carries a Source link in its sidebar footer for exactly that; point it at your own fork if you modify it.
