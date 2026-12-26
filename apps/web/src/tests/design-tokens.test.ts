import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

const root = join(import.meta.dirname, '../..')
const css = readFileSync(join(root, 'src/index.css'), 'utf8')

type Colour = { L: number; C: number; H: number }

/** The colours one block of the stylesheet declares. */
function coloursIn(selector: string): Map<string, Colour> {
  const body = css.split(`\n${selector} {`)[1]!.split('\n}')[0]!
  return new Map(
    [...body.matchAll(/--([a-z-]+): lch\(([\d.]+) ([\d.]+) ([\d.]+)\);/g)].map((m) => [
      m[1]!,
      { L: Number(m[2]), C: Number(m[3]), H: Number(m[4]) },
    ]),
  )
}

function luminance({ L, C, H }: Colour): number {
  const h = (H * Math.PI) / 180
  const [a, bb] = [C * Math.cos(h), C * Math.sin(h)]
  const fy = (L + 16) / 116
  const [fx, fz] = [fy + a / 500, fy - bb / 200]
  const e = 216 / 24389
  const k = 24389 / 27
  const inv = (f: number) => (f ** 3 > e ? f ** 3 : (116 * f - 16) / k)
  // CSS reads `lch()` under D50, which the matrix then takes to sRGB.
  const [X, Y, Z] = [inv(fx) * 0.9642956764, inv(fy), inv(fz) * 0.8251046025]
  const lin = [
    3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z,
    -0.9787684 * X + 1.9161415 * Y + 0.033454 * Z,
    0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z,
  ].map((v) => Math.min(1, Math.max(0, v)))
  return 0.2126 * lin[0]! + 0.7152 * lin[1]! + 0.0722 * lin[2]!
}

function contrast(a: Colour, b: Colour): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

const sources = (folder: string) =>
  readdirSync(join(root, 'src', folder), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => ({
      file: `${folder}/${file}`,
      source: readFileSync(join(root, 'src', folder, file), 'utf8'),
    }))

const found = (folders: string[], wrong: RegExp) =>
  folders
    .flatMap(sources)
    .flatMap(({ file, source }) =>
      [...source.matchAll(wrong)].map(([match]) => `${file}: ${match}`),
    )

/** WCAG AAA for what is read, and AA for the rest. */
it('keeps every text readable on every ground', () => {
  const page = coloursIn(':root')
  const on = (ground: string, name: string) =>
    coloursIn(ground).get(name) ?? page.get(name)!
  const surfaces = [
    ['[data-ground="sub"]', 'background'],
    [':root', 'stage'],
    ['[data-ground="card"]', 'card'],
    [':root', 'hover'],
    ['[data-ground="menu"]', 'popover'],
  ] as const
  for (const [ground, surface] of surfaces) {
    const under = on(ground, surface)
    expect(contrast(on(ground, 'foreground'), under), surface).toBeGreaterThanOrEqual(7)
    for (const text of ['muted-foreground', 'positive', 'attention', 'destructive']) {
      expect(
        contrast(on(ground, text), under),
        `${text} on ${surface}`,
      ).toBeGreaterThanOrEqual(4.5)
    }
  }
  for (const fill of ['primary', 'primary-hover']) {
    expect(
      contrast(page.get('primary-foreground')!, page.get(fill)!),
    ).toBeGreaterThanOrEqual(4.5)
  }
})

it('sets no text below 14px', () => {
  const sizes = [...css.matchAll(/--text-[a-z0-9]+:\s*(\d+)px/g)].map((m) => Number(m[1]))
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(14)
  expect(
    found(
      ['components', 'features', 'layout'],
      /text-\[(?:0\.[0-7]\d*|0\.8[0-6]?\d*)rem\]|text-\[(?:\d|1[0-3])(?:\.\d+)?px\]/g,
    ),
  ).toEqual([])
})

it('names a width where it is used, and never measures one', () => {
  expect(found(['features', 'layout'], /(?:max-w|min-w|w)-\[\d+(?:\.\d+)?px\]/g)).toEqual(
    [],
  )
})

/** `shadcn add` writes these, and Base UI sets no such attribute, so the style never applies. */
it('styles no attribute that Base UI never sets', () => {
  expect(found(['components'], /data-(?:horizontal|vertical)[:/]/g)).toEqual([])
})
