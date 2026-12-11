/**
 * Guided tour: after the greeting, MetaMate walks through the product module by module on its own
 * (navigate, give an overview plus a few specifics, move on) until the last module.
 *
 * Interruptions: when the prospect speaks (or types), the tour pauses at the next safe point; MetaMate
 * answers through the normal conversation path (which may navigate or bring in an expert); once the
 * call has been quiet for a moment and no hand-off is active, the tour continues with the next module.
 * Ending the demo stops the tour. All provider work is injected, so the control flow is unit-tested.
 */

export interface TourModule {
  title: string;
  /** What to open, as a goal for the browser planner; null = the page already on screen. */
  goal: string | null;
}

export interface TourDeps {
  planModules(): Promise<TourModule[]>;
  /** Opens a module; true only for a verified page change. Should give up early when shouldStop(). */
  navigateTo(goal: string, shouldStop: () => boolean): Promise<boolean>;
  /** Optional fast path tried before navigateTo (e.g. click the matching menu label); true when opened. */
  openModule?(module: TourModule): Promise<boolean>;
  /** Overview + specifics of the page now on screen. */
  narrate(module: TourModule): Promise<string>;
  /** Records and speaks a line (returns once queued). */
  say(text: string): Promise<void>;
  /** Resolves when queued speech has finished or was cut off. */
  waitSpeechIdle(): Promise<void>;
  /** True while a hand-off or follow-up scheduling owns the conversation. */
  isBlocked(): boolean;
  sleep(ms: number): Promise<void>;
  now(): number;
  productName: string;
}

export interface TourOptions {
  /** Quiet time after a prospect turn before the tour continues. */
  resumeAfterMs: number;
  pollMs: number;
  /** Pause between modules. */
  gapMs: number;
}

const DEFAULTS: TourOptions = { resumeAfterMs: 3000, pollMs: 400, gapMs: 700 };

interface TourState {
  stopped: boolean;
  /** Prospect turns currently being handled. */
  busy: number;
  /** Increments on every prospect turn; used to notice an interruption. */
  turns: number;
  lastActivity: number;
}

const tours = new Map<string, TourState>();

export function isTourRunning(sessionId: string): boolean {
  return tours.has(sessionId);
}

/** Stops the tour for a session (demo ended). Safe to call twice. */
export function stopTour(sessionId: string): void {
  const state = tours.get(sessionId);
  if (state) state.stopped = true;
  tours.delete(sessionId);
}

/** Called around every prospect turn so the tour pauses while MetaMate answers. */
export function tourActivity(sessionId: string, phase: 'start' | 'end', now = Date.now()): void {
  const state = tours.get(sessionId);
  if (!state) return;
  if (phase === 'start') {
    state.busy++;
    state.turns++;
  } else {
    state.busy = Math.max(0, state.busy - 1);
  }
  state.lastActivity = now;
}

/** Labels that must never be part of a tour (they end the session or change data). */
const UNSAFE_MODULE = /\b(log ?out|sign ?out|log ?off|delete|remove|reset|deactivate|close account)\b/i;

/** Cleans the planner's module list: drops unsafe or duplicate entries, caps the length. */
export function sanitizeModules(modules: TourModule[], max = 6): TourModule[] {
  const seen = new Set<string>();
  const out: TourModule[] = [];
  for (const m of modules) {
    const title = m.title.trim().slice(0, 60);
    if (!title || UNSAFE_MODULE.test(title) || (m.goal && UNSAFE_MODULE.test(m.goal))) continue;
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, goal: m.goal?.trim() ? m.goal.trim().slice(0, 200) : null });
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Runs the tour in the background. Resolves when the tour finishes, is stopped, or fails; never throws.
 * Returns the number of modules presented (for logs and tests).
 */
export async function runTour(sessionId: string, deps: TourDeps, options: Partial<TourOptions> = {}): Promise<number> {
  const opts = { ...DEFAULTS, ...options };
  if (tours.has(sessionId)) return 0;
  const state: TourState = { stopped: false, busy: 0, turns: 0, lastActivity: deps.now() };
  tours.set(sessionId, state);
  const alive = (): boolean => !state.stopped && tours.get(sessionId) === state;
  const interrupted = (): boolean => !alive() || state.busy > 0 || deps.isBlocked();

  /** Waits until nobody is talking to MetaMate and no hand-off is active. */
  const waitForClearance = async (): Promise<boolean> => {
    while (alive()) {
      // A hand-off just ending often leads straight into a follow-up offer: restart the quiet period.
      if (deps.isBlocked()) state.lastActivity = deps.now();
      const quietFor = deps.now() - state.lastActivity;
      if (state.busy === 0 && !deps.isBlocked() && quietFor >= opts.resumeAfterMs) return true;
      await deps.sleep(opts.pollMs);
    }
    return false;
  };

  let presented = 0;
  try {
    const modules = sanitizeModules(await deps.planModules());
    if (!alive() || modules.length === 0) return 0;

    let resumeNote = false;
    let i = 0;
    let attempts = 0;
    while (i < modules.length) {
      if (!(await waitForClearance())) return presented;
      const module = modules[i]!;
      const turnsAtStart = state.turns;
      if (resumeNote) {
        await deps.say(`Let me continue the tour with ${module.title}.`);
        resumeNote = false;
      } else if (i > 0) {
        await deps.say(`Next, let's look at ${module.title}.`);
      }

      if (module.goal) {
        const fast = deps.openModule ? await deps.openModule(module).catch(() => false) : false;
        const opened = fast || (await deps.navigateTo(module.goal, interrupted));
        if (!alive()) return presented;
        if (state.turns !== turnsAtStart || deps.isBlocked()) {
          // The prospect spoke while we were opening it: answer first, then retry this module once.
          resumeNote = true;
          if (++attempts <= 1) continue;
        } else if (!opened) {
          await deps.say(`I couldn't open ${module.title} right now, so let's move on.`);
          i++;
          attempts = 0;
          continue;
        }
      }

      const text = await deps.narrate(module);
      if (!alive()) return presented;
      if (state.turns !== turnsAtStart || deps.isBlocked()) {
        resumeNote = true;
        if (++attempts <= 1) continue;
      }
      if (text.trim()) {
        await deps.say(text);
        await deps.waitSpeechIdle();
        presented++;
      }
      // Interrupted while speaking: the module counts as covered; the answer comes first, then we move on.
      if (state.turns !== turnsAtStart) resumeNote = true;
      i++;
      attempts = 0;
      if (i < modules.length) await deps.sleep(opts.gapMs);
    }

    if (await waitForClearance()) {
      await deps.say(`That completes the tour of ${deps.productName}. What would you like to explore in more detail?`);
    }
    return presented;
  } catch {
    return presented; // the tour is best effort: the conversation keeps working without it
  } finally {
    if (tours.get(sessionId) === state) tours.delete(sessionId);
  }
}
