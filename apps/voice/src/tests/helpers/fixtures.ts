import type { OpenedCall } from "../../api.ts";

const NINE_TO_FIVE = [{ start: "09:00", end: "17:00" }];

/** What the API answers when a call opens. */
export function makeOpenedCall(overrides: Partial<OpenedCall> = {}): OpenedCall {
  return {
    pass: "a-pass",
    greeting: "You're speaking with an AI assistant. Thanks for calling Test Business.",
    models: {
      speechToText: {
        provider: null,
        model: "deepgram/nova-3",
        voice: null,
        key: null,
        learnsNames: true,
      },
      languageModel: {
        provider: null,
        model: "google/gemma-4-31b-it",
        voice: null,
        key: null,
        reasoning: null,
      },
      textToSpeech: {
        provider: null,
        model: "cartesia/sonic-3.6",
        voice: "9626c31c-bec5-4cca-baa8-f8ba9e84c8bc",
        key: null,
      },
    },
    business: {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Test Business",
      industry: "Pet services",
      description: "A test business.",
      timezone: "America/New_York",
      hours: {
        weekly: {
          mon: NINE_TO_FIVE,
          tue: NINE_TO_FIVE,
          wed: NINE_TO_FIVE,
          thu: NINE_TO_FIVE,
          fri: NINE_TO_FIVE,
          sat: [],
          sun: [],
        },
        exceptions: [],
      },
      takesBookings: true,
    },
    agent: {
      name: "Riley",
      farewell: "Goodbye.",
      fallback: "Let me check with the team and get back to you.",
    },
    services: [
      {
        id: "33333333-3333-4333-8333-333333333331",
        name: "Haircut",
        price: "$45",
        description: "Wash, cut and style",
        durationMinutes: 30,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiredResources: [],
      },
      {
        id: "33333333-3333-4333-8333-333333333332",
        name: "Colour",
        price: "$120",
        durationMinutes: 120,
        bufferBeforeMinutes: 10,
        bufferAfterMinutes: 15,
        requiredResources: [],
      },
    ],
    answers: [],
    caller: { phone: "+14155550123", name: null },
    ...overrides,
  };
}
