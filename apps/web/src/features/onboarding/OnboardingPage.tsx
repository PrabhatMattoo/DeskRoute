import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { client } from '@/lib/client'
import { businessQuery } from '@/lib/queries'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { IndustryPicker } from './IndustryPicker'

/** Every zone the platform knows. The backend validates against the same list. */
const TIMEZONES: string[] = Intl.supportedValuesOf('timeZone')

/** What the agent needs to hold a call. Services, hours and the calendar are what
 *  it books on, and live on Home's setup checklist. */
export function OnboardingPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [name, setName] = useState('')
  const [industry, setIndustry] = useState('')
  const [timezone, setTimezone] = useState(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  )

  const ready = name.trim().length > 0 && industry.trim().length > 0

  const finish = useMutation({
    mutationFn: () =>
      parseResponse(
        client.onboarding.$post({
          json: {
            name: name.trim(),
            industry: industry.trim(),
            timezone,
            agentProfile: {
              name: 'Your agent',
              greeting: `Thanks for calling ${name.trim()}. How can I help?`,
              farewell: 'Thanks for calling. Have a good day.',
              fallback:
                'I am not sure about that one, but I will pass it on and someone will get back to you.',
            },
          },
        }),
      ),
    onSuccess: async () => {
      // The router reads its answer once, so it has to be told that it changed.
      await qc.invalidateQueries(businessQuery)
      await navigate('/')
    },
  })

  return (
    <div className="min-h-screen bg-background px-6 py-12">
      <div className="mx-auto flex w-full max-w-narrow flex-col gap-9">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Set up your receptionist
          </h1>
          <p className="mt-1 text-md text-muted-foreground">
            Tell your agent about your business, then talk to it. Everything else can wait
            until you have heard it work.
          </p>
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="biz-name" className="font-medium text-foreground">
              Business name
            </label>
            <p className="text-muted-foreground">
              Your agent says this out loud the moment it answers a call.
            </p>
            <Input
              id="biz-name"
              className="mt-1 w-field-lg"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="font-medium text-foreground">Kind of business</span>
            <p className="text-muted-foreground">
              Your agent only uses this if a caller asks what you do.
            </p>
            <IndustryPicker value={industry} onChange={setIndustry} />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="tz" className="font-medium text-foreground">
              Timezone
            </label>
            <p className="text-muted-foreground">
              Your agent quotes every time in this zone. We guessed from your browser.
            </p>
            <Select value={timezone} onValueChange={(v) => v && setTimezone(v)}>
              <SelectTrigger id="tz" className="mt-1 w-field-lg">
                <SelectValue placeholder="Pick a timezone" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {TIMEZONES.map((tz) => (
                  <SelectItem key={tz} value={tz}>
                    {tz}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Button
          size="lg"
          className="self-start"
          disabled={!ready || finish.isPending}
          onClick={() => finish.mutate()}
        >
          {finish.isPending ? 'Setting up…' : 'Finish setup'}
        </Button>
      </div>
    </div>
  )
}
