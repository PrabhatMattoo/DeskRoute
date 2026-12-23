import type { authClient } from './auth-client'

/** What Better Auth answers a form with, in the words of what the person tried. */
const FORM_MESSAGES: Partial<Record<keyof typeof authClient.$ERROR_CODES, string>> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match.",
  INVALID_EMAIL: "That email address isn't complete.",
  PASSWORD_TOO_SHORT: 'Use a password of 8 characters or more.',
  PASSWORD_TOO_LONG: 'Use a password of 128 characters or fewer.',
}

/** What comes back in the address after Google, or from our own closed registration. */
const RETURN_MESSAGES: Record<string, string> = {
  registration_closed: 'This DeskRoute already has an owner. Sign in instead.',
  access_denied: "Google didn't get your permission.",
  account_not_linked:
    "That Google account isn't connected to DeskRoute yet. Sign in with your password.",
}

const MESSAGES: Record<string, string> = { ...FORM_MESSAGES, ...RETURN_MESSAGES }

export const TOO_MANY_TRIES = 'That was too many tries. Wait a minute, then try again.'

export const authMessage = (code: string | null | undefined) =>
  (code && MESSAGES[code]) || "That didn't work because of an internal error. Try again."
