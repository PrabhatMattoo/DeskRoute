import anthropicLogo from '@/assets/logos/anthropic.svg'
import cartesiaLogo from '@/assets/logos/cartesia.svg'
import deepgramLogo from '@/assets/logos/deepgram.svg'
import elevenLabsLogo from '@/assets/logos/elevenlabs.svg'
import geminiLogo from '@/assets/logos/gemini.svg'
import googleCalendarLogo from '@/assets/logos/google-calendar.svg'
import liveKitLogo from '@/assets/logos/livekit.png'
import openAiLogo from '@/assets/logos/openai.svg'
import openRouterLogo from '@/assets/logos/openrouter.svg'
import type { AiJob, AiProvider } from '@/lib/api-types'

/** What a page and a card say about an integration, whether it is connected or not. */
export interface Identity {
  /** Null for the phone number, which belongs to no company. */
  logo: string | null
  /** One line, on the card and under the page's title. */
  summary: string
  /** What it is, what the agent does with it, and who bills for it. */
  about: string
  docs: { name: string; url: string }
}

export const JOB_NAMES: Record<AiJob, string> = {
  'speech-to-text': 'Speech to text',
  'language-model': 'Language model',
  'text-to-speech': 'Text to speech',
}

export const LIVEKIT_NAME = 'LiveKit Inference'

export const LIVEKIT: Identity = {
  logo: liveKitLogo,
  summary: 'Models from many companies, with no key to add',
  about:
    'LiveKit Inference runs models from OpenAI, Deepgram, Cartesia and others on the LiveKit account that already carries your calls. A new agent starts with it, so there is nothing to connect. LiveKit bills that account for what the agent uses.',
  docs: { name: 'LiveKit', url: 'https://docs.livekit.io/agents/models/inference/' },
}

export const PROVIDERS: Record<AiProvider, Identity & { keyUrl: string }> = {
  deepgram: {
    logo: deepgramLogo,
    summary: 'Speech to text and voices for live conversation',
    about:
      'Deepgram turns speech into text, and text into speech. Your agent can use it to hear callers, to speak to them, or both. Deepgram bills your own account.',
    docs: { name: 'Deepgram', url: 'https://developers.deepgram.com/docs' },
    keyUrl: 'https://console.deepgram.com/',
  },
  elevenlabs: {
    logo: elevenLabsLogo,
    summary: 'Lifelike voices and live speech to text',
    about:
      'ElevenLabs is known for voices that sound like people, and it transcribes live speech as well. Your agent can use it to speak to callers, to hear them, or both. ElevenLabs bills your own account.',
    docs: { name: 'ElevenLabs', url: 'https://elevenlabs.io/docs' },
    keyUrl: 'https://elevenlabs.io/app/developers/api-keys',
  },
  cartesia: {
    logo: cartesiaLogo,
    summary: 'Voices built for real-time conversation',
    about:
      'Cartesia makes voices that start speaking almost at once, which suits a phone call. Your agent uses it to speak to callers. Cartesia bills your own account.',
    docs: { name: 'Cartesia', url: 'https://docs.cartesia.ai' },
    keyUrl: 'https://play.cartesia.ai/keys',
  },
  openai: {
    logo: openAiLogo,
    summary: 'GPT models for the conversation and its summary',
    about:
      'OpenAI makes the GPT models. Your agent uses one to understand callers, decide what to say and book appointments, and to write the summary after each call. OpenAI bills your own account.',
    docs: { name: 'OpenAI', url: 'https://platform.openai.com/docs' },
    keyUrl: 'https://platform.openai.com/api-keys',
  },
  anthropic: {
    logo: anthropicLogo,
    summary: 'Claude models for the conversation and its summary',
    about:
      'Anthropic makes the Claude models. Your agent uses one to understand callers, decide what to say and book appointments, and to write the summary after each call. Anthropic bills your own account.',
    docs: { name: 'Anthropic', url: 'https://platform.claude.com/docs' },
    keyUrl: 'https://platform.claude.com/settings/keys',
  },
  google: {
    logo: geminiLogo,
    summary: 'Gemini models for the conversation and its summary',
    about:
      'Google Gemini is a family of models from Google. Your agent uses one to understand callers, decide what to say and book appointments, and to write the summary after each call. Google bills your own account.',
    docs: { name: 'Gemini', url: 'https://ai.google.dev/gemini-api/docs' },
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  openrouter: {
    logo: openRouterLogo,
    summary: 'Models from many companies, with one key',
    about:
      'OpenRouter passes requests on to models from OpenAI, Anthropic, Google and many others. Your agent uses one to understand callers, decide what to say and book appointments, and to write the summary after each call. OpenRouter bills your own account.',
    docs: { name: 'OpenRouter', url: 'https://openrouter.ai/docs' },
    keyUrl: 'https://openrouter.ai/settings/keys',
  },
}

export const GOOGLE_CALENDAR: Identity = {
  logo: googleCalendarLogo,
  summary: 'Free times to offer callers, and a place for bookings',
  about:
    'Your agent reads when you are busy, offers callers only the times that are free, and writes each appointment into the calendar you choose. When you move or delete one in Google Calendar, DeskRoute follows.',
  docs: { name: 'Google Calendar', url: 'https://support.google.com/calendar' },
}

export const PHONE_NUMBER: Identity = {
  logo: null,
  summary: 'The number customers call to reach your agent',
  about:
    'Keep a number you already have with a phone provider, and have it send the calls to your agent. Any provider that supports SIP trunks works, such as Twilio or Telnyx. The number stays with your provider, who bills you for it.',
  docs: {
    name: 'SIP trunk',
    url: 'https://docs.livekit.io/telephony/start/sip-trunk-setup/',
  },
}
