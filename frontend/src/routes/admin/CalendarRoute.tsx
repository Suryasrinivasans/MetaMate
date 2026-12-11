import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { CalendarPage, type CalendarView } from '@/admin/calendar/CalendarPage'
import type { AgentActivityItem } from '@/admin/calendar/components/AgentActivity'
import { Toast } from '@/common/components/Toast'
import { useLoad } from '@/hooks/useLoad'
import { listClients, listDemos } from '@/services/directoryApi'
import { listProducts } from '@/services/productApi'
import { productTone, toDemoSummary } from './data'
import { useScheduler } from './useScheduler'

function startOfWeek(d: Date): Date {
  const s = new Date(d)
  s.setHours(0, 0, 0, 0)
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7)) // Monday
  return s
}

function ago(iso: string): string {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (min < 1) return 'just now'
  if (min < 60) return `${min} min ago`
  const h = Math.round(min / 60)
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`
}

/** /admin/calendar: the delivered CalendarPage over the real demo list; booking uses the real schedule API. */
export default function CalendarRoute() {
  const navigate = useNavigate()
  const [view, setView] = useState<CalendarView>('week')
  const [rangeStart, setRangeStart] = useState(() => startOfWeek(new Date()))
  const [hidden, setHidden] = useState<string[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const { state, reload } = useLoad(async (signal) => {
    const [demos, products, clients] = await Promise.all([listDemos(signal), listProducts(signal), listClients(signal)])
    return { demos, products, clients }
  }, [])
  const data = state.status === 'ready' ? state.data : null
  const scheduler = useScheduler(data?.products ?? [], data?.clients ?? [], reload)

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 4000)
    return () => window.clearTimeout(t)
  }, [toast])

  function shift(dir: 1 | -1) {
    setRangeStart((d) => {
      const n = new Date(d)
      if (view === 'month') n.setMonth(n.getMonth() + dir)
      else n.setDate(n.getDate() + dir * (view === 'day' ? 1 : 7))
      return n
    })
  }

  // Real booking history: demos booked from this console (newest first). Nothing is invented.
  const activity: AgentActivityItem[] = data
    ? data.demos
        .filter((d) => d.session.type === 'SCHEDULED')
        .sort((a, b) => Date.parse(b.session.createdAt) - Date.parse(a.session.createdAt))
        .slice(0, 6)
        .map((d) => ({ id: d.session.id, kind: 'booked' as const, text: `${d.prospect.name} booked for ${d.productName}${d.standby ? ` · ${d.standby.name} on standby` : ''}`, when: ago(d.session.createdAt) }))
    : []

  return (
    <>
      <CalendarPage
        view={view}
        onViewChange={(v) => {
          setView(v)
          setRangeStart((d) => (v === 'week' ? startOfWeek(d) : v === 'month' ? new Date(d.getFullYear(), d.getMonth(), 1) : d))
        }}
        rangeStart={rangeStart.toISOString()}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        onToday={() => setRangeStart(view === 'week' ? startOfWeek(new Date()) : view === 'month' ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : new Date())}
        demos={data ? data.demos.filter((d) => d.session.scheduledFor || d.session.startedAt).map(toDemoSummary) : []}
        products={data ? data.products.map((p) => ({ id: p.id, name: p.name, tone: productTone(p.id) })) : []}
        hiddenProductIds={hidden}
        onToggleProduct={(id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))}
        selectedDemoId={selected}
        onSelectDemo={setSelected}
        activity={activity}
        loading={state.status === 'loading'}
        error={state.status === 'error' ? state.message : null}
        onRetry={reload}
        onOpenAsClient={() => setToast('Client links are personal and only shown when a demo is booked. Book again to get a fresh link.')}
        onViewAnalytics={(id) => navigate(`/admin/analytics/calls/${id}`)}
        onCancelDemo={() => setToast('Cancelling a booked demo is not supported yet.')}
        onSchedule={() => scheduler.open()}
        now={new Date()}
      />
      {scheduler.element}
      <Toast message={toast} tone="info" />
    </>
  )
}
