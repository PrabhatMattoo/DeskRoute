/** Plays before the owner's greeting and cannot be edited, so every caller knows they speak to an AI. */

export type Disclosure = { text: string; version: string };

const RECORDED: Disclosure = {
  text: "Just so you know, you're speaking with an AI assistant, and this call is recorded.",
  version: "2026-08-v1",
};

const NOT_RECORDED: Disclosure = {
  text: "Just so you know, you're speaking with an AI assistant.",
  version: "2026-08-norec-v1",
};

/** Text and version together, so a call cannot be stamped with a wording it never heard. */
export function disclosureFor(recorded: boolean): Disclosure {
  return recorded ? RECORDED : NOT_RECORDED;
}

export function buildGreeting(ownGreeting: string, recorded: boolean): Disclosure {
  const { text, version } = disclosureFor(recorded);
  return { text: `${text} ${ownGreeting}`.trim(), version };
}
