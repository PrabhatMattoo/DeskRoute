# Self-hosting

Run DeskRoute on your own computer to try it out, or on a server to answer real calls. The same command installs both.

- [Requirements](#requirements)
- [Run locally](#run-locally)
- [Run on a server](#run-on-a-server)
- [Set up your agent](#set-up-your-agent)
- [Configuration](#configuration)
  - [Google Calendar](#google-calendar)
  - [Phone number](#phone-number)
  - [Recordings](#recordings)
  - [LiveKit Cloud](#livekit-cloud)
  - [Your own Postgres](#your-own-postgres)
  - [Your own reverse proxy](#your-own-reverse-proxy)
  - [All settings](#all-settings)
- [Manage DeskRoute](#manage-deskroute)
- [Reset the password](#reset-the-password)
- [Back up and restore](#back-up-and-restore)
- [Troubleshooting](#troubleshooting)
- [Uninstall](#uninstall)

## Requirements

| | Your computer | A server |
|---|---|---|
| **System** | macOS, Linux, or Windows with [WSL](https://learn.microsoft.com/windows/wsl/install) | Ubuntu or Debian |
| **Docker** | On a Mac, [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/) | Installed for you |
| **CPU and memory** | 2 CPUs and 4 GB | 2 CPUs and 4 GB for 2 calls at the same time, 4 CPUs and 8 GB for 4 |
| **Domain** | None | One, such as `desk.example.com` |

DeskRoute also needs AI models to hear, think and speak. Create a key at one provider for each job. Deepgram and ElevenLabs can do both speech jobs with one key.

| Provider | Speech to text | Text to speech | Language model |
|---|---|---|---|
| [Deepgram](https://console.deepgram.com) | Yes | Yes | |
| [ElevenLabs](https://elevenlabs.io/app/developers/api-keys) | Yes | Yes | |
| [Cartesia](https://play.cartesia.ai/keys) | | Yes | |
| [OpenAI](https://platform.openai.com/api-keys) | | | Yes |
| [Anthropic](https://platform.claude.com/settings/keys) | | | Yes |
| [Google Gemini](https://aistudio.google.com/apikey) | | | Yes |
| [OpenRouter](https://openrouter.ai/settings/keys) | | | Yes |

Give a key no expiry date, because calls stop working on the day it expires. An ElevenLabs key needs access to **Text to Speech**, **Speech to Text**, **Voices** and **Models**. With [LiveKit Cloud](#livekit-cloud), the models are included and no key is needed.

## Run locally

1. Start Docker, and run this command.

   On a Mac:

   ```bash
   curl -fsSL https://github.com/PrabhatMattoo/DeskRoute/releases/latest/download/install.sh | sh
   ```

   On Linux, or in WSL on Windows:

   ```bash
   curl -fsSL https://github.com/PrabhatMattoo/DeskRoute/releases/latest/download/install.sh | sudo sh
   ```

2. Choose **This computer**, and choose where LiveKit will run. [LiveKit](https://livekit.com) is the software that carries the calls.
3. Open the setup link that the installer prints, and create your account.
4. [Set up your agent](#set-up-your-agent).

DeskRoute opens at `http://localhost:9797`, on this computer only. The installer asks for another port if 9797 is in use.

On your own computer, you talk to your agent in the browser. You need no phone provider for that.

A real phone call comes from the internet: the phone provider connects to the computer that LiveKit runs on. A home router blocks that connection. To take phone calls, do one of these:

- [Run DeskRoute on a server](#run-on-a-server), which the provider can reach.
- Choose [LiveKit Cloud](#livekit-cloud) in step 2. The provider connects to LiveKit Cloud, and the agent on your computer connects to it from the inside.

## Run on a server

Choose a server near your callers, because distance adds a delay to every reply.

1. At your domain's DNS provider, add an `A` record that points the domain to the server's IP address.
2. Open these ports in the firewall of your server's provider:

   | Port | Used for |
   |---|---|
   | 80 TCP, 443 TCP and UDP | The dashboard |
   | 7881 TCP, 7882 UDP | Sound to and from a browser |
   | 5060 TCP and UDP, 10000 to 10039 UDP | Phone calls |

3. On the server, run:

   ```bash
   curl -fsSL https://github.com/PrabhatMattoo/DeskRoute/releases/latest/download/install.sh | sudo sh
   ```

4. Choose **A server with a domain**, enter the domain, and choose where LiveKit will run.
5. Open the setup link that the installer prints, and create your account. Anybody with this link can create the account until you do.
6. [Set up your agent](#set-up-your-agent).

DeskRoute gets the HTTPS certificate for your domain and renews it.

## Set up your agent

1. Enter your business's name, its kind and its timezone.
2. Under **Integrations**, open each provider that you have a key for, paste the key and press **Connect**.
3. On the same page, turn on **Use** for each job that the provider should do, and save. Your agent needs all three jobs: **Speech to text**, **Language model** and **Text to speech**.
4. Under **Settings**, add your services and check your opening hours.
5. On **Home**, press **Test agent** and talk to your agent.

## Configuration

The settings are in the `.env` file in DeskRoute's folder: `/opt/deskroute` on Linux, and `~/deskroute` on a Mac.

To change a setting, edit the file and run the install command again.

### Google Calendar

Your agent books appointments only when a calendar is connected. Without one, it answers questions and passes booking requests on to you.

Google requires an app of your own for this. To create the app:

1. Create a project in the [Google Cloud console](https://console.cloud.google.com).
2. Enable the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) in the project.
3. In [Google Auth Platform](https://console.cloud.google.com/auth/overview), enter an app name and your email address, and choose **External**.
4. Under **Audience**, press **Publish app**. An app that stays in Testing loses access to your calendar after 7 days.
5. Under **Clients**, create a client of the type **Web application**, and add the address of your DeskRoute as a redirect URI:

   | DeskRoute runs on | Redirect URI |
   |---|---|
   | A server | `https://desk.example.com/api/auth/callback/google` |
   | This computer | `http://localhost:9797/api/auth/callback/google` |

6. Copy the client ID and the client secret. Google shows the secret only once.

To connect your calendar:

1. In `.env`, fill in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, and run the install command again.
2. In DeskRoute, open **Integrations → Google Calendar** and press **Connect**.
3. Google warns that it hasn't verified the app. The app is your own, and you can choose **Advanced** and continue.
4. Allow every permission that Google asks about.
5. Choose the calendar for your appointments, and save.

### Phone number

DeskRoute works with a number from any phone provider that supports SIP trunks. You create one trunk at the provider. DeskRoute sets up everything in LiveKit.

1. In DeskRoute, open **Integrations → Phone number**.
2. Under **Provider's addresses**, paste the addresses of your provider from below. DeskRoute refuses calls from every other address. With LiveKit Cloud, DeskRoute doesn't ask for them.
3. Enter your number with its country code, and press **Add number**.
4. Copy the **SIP address** that the page now shows, and follow the steps for your provider.
5. Call the number. The page shows **In use** after the first call.

#### Twilio

Twilio's [addresses](https://www.twilio.com/docs/sip-trunking/ip-addresses):

```
54.172.60.0/30, 54.244.51.0/30, 54.171.127.192/30, 35.156.191.128/30, 54.65.63.192/30, 54.169.127.128/30, 54.252.254.64/30, 177.71.206.192/30
```

In the [Twilio Console](https://console.twilio.com):

1. Open **Elastic SIP Trunking → Manage → Trunks** and create a trunk.
2. Under **General**, leave **Secure Trunking** off. With LiveKit Cloud, turn it on.
3. Under **Origination**, press **Add new Origination URI** and paste the SIP address from DeskRoute.
4. Under **Numbers**, press **Add a number → Add an Existing Number** and choose your number.

#### Telnyx

Telnyx's [addresses](https://sip.telnyx.com) for the United States:

```
192.76.120.10, 64.16.250.10
```

In the [Telnyx portal](https://portal.telnyx.com):

1. Open **Real-Time Communications → Voice → SIP Trunking** and create a connection of the type **FQDN**.
2. Add the host from the SIP address as the FQDN. The host is the part between `sip:` and `;`. Set the port to `5060`. With LiveKit Cloud, set the port to `5061`.
3. In the inbound settings, choose `+E.164` for both number formats and **TCP** as the transport. With LiveKit Cloud, choose **TLS** as the transport and **SRTP** for encrypted media.
4. Assign your number to the connection.

#### Other providers

Look up the provider's signalling addresses in its documentation. LiveKit has [steps for Plivo, Wavix and others](https://docs.livekit.io/telephony/start/sip-trunk-setup/). Follow only the part on the provider's own site.

#### A number from LiveKit

LiveKit Cloud rents out US numbers, which need no trunk. Add the number in DeskRoute. In LiveKit Cloud, open **Telephony → Phone Numbers**, choose **Assign dispatch rule** in the number's menu, and choose **DeskRoute**.

### Recordings

Recordings need S3 storage, for example [Cloudflare R2](https://developers.cloudflare.com/r2/).

1. In `.env`, fill in the five lines that start with `S3_`, and run the install command again. With your own LiveKit, this downloads another 1.2 GB.
2. In DeskRoute, open **Settings → Agent** and turn on **Record calls**.

Your agent tells every caller that the call is recorded.

### LiveKit Cloud

The installer asks where LiveKit will run. [LiveKit Cloud](https://cloud.livekit.io) is LiveKit's hosted service.

| | LiveKit on your machine | LiveKit Cloud |
|---|---|---|
| **Account** | None | Needed |
| **AI models** | Your own keys | Included, or your own keys |
| **Phone calls** | On a server | On a server, or on a computer at home |
| **Background noise on phone calls** | Not removed | Removed |
| **Encryption between the phone provider and LiveKit** | No | Yes |
| **Limit** | The size of your machine | Your LiveKit plan |

On LiveKit's free plan, calls stop when the month's allowance is used up.

The installer asks for the **URL**, the **API key**, the **API secret** and the **SIP URI**. All four are in your project's settings. You create no trunk and no dispatch rule in LiveKit, because DeskRoute does that when you add a phone number.

To switch later, change the four `LIVEKIT_` lines in `.env` and run the install command again. To go back to LiveKit on your machine, leave all four blank.

### Your own Postgres

Set `DATABASE_URL` in `.env`, and run the install command again. DeskRoute doesn't start its own Postgres after that.

### Your own reverse proxy

On a server, create `/opt/deskroute/compose.override.yaml`:

```yaml
services:
  caddy:
    profiles: [off]
  api:
    ports: ["127.0.0.1:8090:8090"]
  livekit:
    ports: ["127.0.0.1:7880:7880"]
```

In your proxy:

1. Refuse `/api/agent`.
2. Send `/rtc` to port 7880, with WebSockets allowed.
3. Send everything else to port 8090.
4. Replace the `X-Forwarded-For` header with the visitor's address. DeskRoute counts sign-in attempts by that address.

Run the install command again.

### All settings

| Setting | What it is |
|---|---|
| `PUBLIC_URL` | The address that DeskRoute opens at |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_SIP_URI` | Your [LiveKit Cloud](#livekit-cloud) project. Leave `LIVEKIT_URL` blank to run LiveKit on your machine |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Your [Google app](#google-calendar) |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Storage for [recordings](#recordings) |
| `DATABASE_URL` | [Your own Postgres](#your-own-postgres). Leave it blank to use the one that DeskRoute runs |
| `KEEP_CALLS_DAYS` | Calls older than this many days are deleted, with their transcripts and recordings. The default is 90 |
| `LOG_LEVEL` | `debug`, `info`, `warn` or `error`. The default is `info` |

The lines under "Filled in for you" are DeskRoute's own secrets. Don't change them, because the saved keys can't be read without them.

## Manage DeskRoute

Run these commands in DeskRoute's folder. On Linux, put `sudo` in front of `docker`.

| To | Run |
|---|---|
| See what is running | `docker compose ps` |
| See the logs | `docker compose logs --tail 50` |
| Stop | `docker compose stop` |
| Start | `docker compose start` |
| Update, or apply a changed setting | The install command |

An update starts the new version beside the old one, and the old one finishes its calls. When an update brings a new version of LiveKit, new calls aren't answered until the current calls have ended. Update at a quiet hour.

Every version has its own install command. The commands in this guide install the newest version. To install another version, put its number in the address: `https://github.com/PrabhatMattoo/DeskRoute/releases/download/v0.4.0/install.sh`. Don't go back to an older version, because it can't read a database that a newer version has changed. Restore a backup instead.

## Reset the password

To change a password that you know, open **Settings → Account**.

To replace a forgotten password, run this on the machine that DeskRoute runs on:

```bash
sudo docker exec deskroute-api-1 reset-password
```

On a Mac, leave out `sudo`. The command prints the account's email and a new password, and signs out every device.

## Back up and restore

A backup is two files: the database and the settings. The keys saved in the database can't be read without the settings.

To make a backup on a server, run:

```bash
cd /opt/deskroute
sudo docker compose exec -T postgres pg_dump -U deskroute -Fc deskroute > ~/deskroute.dump
sudo cat .env > ~/deskroute.env
```

To restore the backup on a new server, copy both files to your home folder there, point the domain to the server and run:

```bash
sudo mkdir -p /opt/deskroute && sudo cp ~/deskroute.env /opt/deskroute/.env
curl -fsSL https://github.com/PrabhatMattoo/DeskRoute/releases/latest/download/install.sh | sudo sh
cd /opt/deskroute
sudo docker compose stop api voice
sudo docker compose exec -T postgres dropdb -U postgres deskroute
sudo docker compose exec -T postgres createdb -U postgres -O deskroute deskroute
sudo docker compose exec -T postgres pg_restore -U deskroute -d deskroute < ~/deskroute.dump
sudo docker compose start api voice
```

The last commands replace everything in the new server's database.

## Troubleshooting

| Problem | What to do |
|---|---|
| The installer says that your domain doesn't answer yet | Check that the domain points to the server, and that ports 80 and 443 are open. |
| The installer says that DeskRoute couldn't start | Run the command that the installer prints to see the reason. Correct the value in `.env`, and run the install command again. |
| The setup link is lost | Run the install command again. It prints the link until the account exists. |
| The browser doesn't offer the microphone | Open DeskRoute at its `https://` address, or at `http://localhost` on your own computer. |
| A test call connects without sound | Check that ports 7881 TCP and 7882 UDP are open. |
| A phone call doesn't arrive | Check the number and its country code in DeskRoute, the provider's addresses, and port 5060. Check that encryption is off at the provider, unless you use LiveKit Cloud. |
| A phone call has no sound | Check that ports 10000 to 10039 UDP are open. |
| Callers hear "We can't take your call right now" | Check on the provider's site that your AI keys work and have credit. |

For anything else, [open an issue](https://github.com/PrabhatMattoo/DeskRoute/issues) with the logs. Remove phone numbers and keys from the logs first.

## Uninstall

These commands delete DeskRoute with its database, settings and calls. This can't be undone.

On Linux:

```bash
cd /opt/deskroute
sudo docker compose down --volumes
sudo rm -r /opt/deskroute
```

On a Mac:

```bash
cd ~/deskroute
docker compose down --volumes
rm -r ~/deskroute
```

Recordings stay in your S3 storage. At your phone provider, remove the trunk.
