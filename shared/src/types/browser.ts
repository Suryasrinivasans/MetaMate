/**
 * Public, display-only browser information for the demo room.
 * PROPOSED (pending Dev B agreement). Dev B's internal browser action interface is
 * NOT defined here.
 *
 * Never put in these types: Hyperbrowser keys, CDP/WebSocket connection URLs,
 * cookies, storage state, or login credentials.
 */

export const BROWSER_STATUSES = ['INITIALIZING', 'READY', 'NAVIGATING', 'FAILED', 'CLOSED'] as const;
export type BrowserStatus = (typeof BROWSER_STATUSES)[number];

/** Names of the validated browser actions (spec section 18), for display only. */
export const BROWSER_ACTION_TYPES = [
  'navigate',
  'inspect_page',
  'click',
  'fill',
  'scroll',
  'go_back',
  'capture_screenshot',
] as const;
export type BrowserActionType = (typeof BROWSER_ACTION_TYPES)[number];

export interface BrowserState {
  status: BrowserStatus;
  /** Current page URL within the product's allowed domains; null before first load. */
  currentUrl: string | null;
  pageTitle: string | null;
}

/**
 * How the prospect sees the product.
 * LIVEKIT_TRACK: native video track in the LiveKit room.
 * LIVE_VIEW_FALLBACK: provider live-view page shown in the demo UI. The URL is sent only
 * to that session's authorised participants and never stored.
 */
export type ScreenShareInfo =
  | { mode: 'LIVEKIT_TRACK'; trackName: string }
  | { mode: 'LIVE_VIEW_FALLBACK'; liveViewUrl: string };

/** browser:ready */
export interface BrowserReadyPayload {
  state: BrowserState;
  screenShare: ScreenShareInfo;
}

/** browser:navigating */
export interface BrowserNavigatingPayload {
  url: string;
  /** Human-readable, e.g. "Opening the Deals page". */
  description: string;
}

/** browser:action-completed */
export interface BrowserActionCompletedPayload {
  action: BrowserActionType;
  description: string;
  state: BrowserState;
}

/** browser:error. `message` is user-safe. */
export interface BrowserErrorPayload {
  message: string;
  /** false = the browser is unusable for the rest of the session. */
  recoverable: boolean;
}
