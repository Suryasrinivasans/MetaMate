const tf = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' })
const df = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const dlf = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
const wdf = new Intl.DateTimeFormat('en-US', { weekday: 'short' })

export const fmtTime = (iso: string) => tf.format(new Date(iso))
export const fmtDate = (iso: string) => df.format(new Date(iso))
export const fmtDateLong = (iso: string) => dlf.format(new Date(iso))
export const fmtWeekday = (iso: string) => wdf.format(new Date(iso))
export const fmtDateTime = (iso: string) => `${fmtDate(iso)} · ${fmtTime(iso)}`
export const addMinutes = (iso: string, min: number) => new Date(new Date(iso).getTime() + min * 60000).toISOString()
export const initials = (name: string) =>
  name.replace(/\(.*?\)/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`
/** "in 25 min", "in 3h 10m", "tomorrow", "Dec 14" relative to `now`. */
export const relativeStart = (iso: string, now: Date = new Date()) => {
  const m = Math.round((new Date(iso).getTime() - now.getTime()) / 60000)
  if (m < 0) return 'started'
  if (m < 60) return `in ${m} min`
  if (m < 24 * 60) return `in ${Math.floor(m / 60)}h ${m % 60}m`
  if (m < 48 * 60) return 'tomorrow'
  return fmtDate(iso)
}
