/**
 * Full-screen blocking overlay shown when a daily Shorts or Reels limit is reached.
 * Rendered in a closed shadow root so YouTube's styles and scripts can't reach it, and
 * styled with Dayframe's dark tokens and the user's accent colour.
 */
import { formatResetCountdown, nextMidnight } from '../lib/wellbeing';

export interface OverlayInfo {
  /** 'count': the daily number of videos is used up; 'time': the daily watch time is. */
  kind: 'count' | 'time';
  count: number;
  limit: number;
  usedMin: number;
  limitMin: number;
  /** 'Shorts' or 'Reels'. */
  noun: string;
  /** 'YouTube' or 'Instagram'. */
  site: string;
  userName: string;
  accent: string;
}

export interface OverlayActions {
  openDashboard(): void;
  continueToYouTube(): void;
  /** Called when the countdown passes midnight. */
  onReset(): void;
}

const CSS = `
:host { all: initial; }
.backdrop {
  position: fixed; inset: 0; z-index: 2147483647;
  display: flex; align-items: center; justify-content: center; padding: 24px;
  background:
    radial-gradient(1000px 520px at 85% -10%, rgb(var(--accent) / 0.12), transparent 60%),
    radial-gradient(800px 480px at -10% 110%, rgb(var(--accent) / 0.07), transparent 60%),
    rgb(13 15 16 / 0.97);
  backdrop-filter: blur(14px);
  font-family: "Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color: rgb(236 238 239);
  -webkit-font-smoothing: antialiased;
  animation: fade .25s ease-out;
}
.card {
  width: 100%; max-width: 440px; box-sizing: border-box;
  padding: 36px 32px 28px; border-radius: 18px; text-align: center;
  background: rgb(21 24 26); border: 1px solid rgb(39 43 47);
  box-shadow: 0 1px 0 rgb(255 255 255 / 0.03) inset, 0 30px 80px -30px rgb(0 0 0 / 0.8);
}
.badge {
  width: 64px; height: 64px; margin: 0 auto 20px; border-radius: 18px;
  display: flex; align-items: center; justify-content: center;
  background: rgb(var(--accent) / 0.12); color: rgb(var(--accent));
  border: 1px solid rgb(var(--accent) / 0.25);
}
h1 { margin: 0 0 8px; font-size: 24px; line-height: 1.25; font-weight: 650; letter-spacing: -0.015em; }
.sub { margin: 0; font-size: 15px; color: rgb(160 166 171); }
.sub b { color: rgb(236 238 239); font-weight: 600; }
.progress { margin: 22px 0 8px; height: 8px; border-radius: 99px; background: rgb(39 43 47); overflow: hidden; }
.bar { height: 100%; border-radius: 99px; background: rgb(var(--accent)); }
.meta { display: flex; justify-content: space-between; font-size: 12px; color: rgb(104 111 117); font-variant-numeric: tabular-nums; }
.reset {
  margin: 22px 0 0; padding: 14px 16px; border-radius: 12px;
  background: rgb(29 33 36); border: 1px solid rgb(39 43 47);
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
}
.reset span { font-size: 13px; color: rgb(160 166 171); }
.reset time { font-size: 20px; font-weight: 600; font-variant-numeric: tabular-nums; color: rgb(var(--accent)); letter-spacing: 0.02em; }
.goal { margin: 22px 0 0; font-size: 16px; font-weight: 550; }
.actions { margin-top: 24px; display: grid; gap: 10px; }
button {
  all: unset; box-sizing: border-box; cursor: pointer; height: 44px; border-radius: 10px;
  display: flex; align-items: center; justify-content: center; gap: 8px;
  font: 500 14px/1 "Inter Variable", Inter, system-ui, sans-serif; transition: filter .15s, background .15s;
}
button:focus-visible { outline: 2px solid rgb(var(--accent) / 0.8); outline-offset: 2px; }
.primary { background: rgb(var(--accent)); color: rgb(10 22 16); }
.primary:hover { filter: brightness(1.06); }
.ghost { background: rgb(29 33 36 / 0.6); color: rgb(236 238 239); border: 1px solid rgb(39 43 47); }
.ghost:hover { background: rgb(29 33 36); }
@keyframes fade { from { opacity: 0 } to { opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .backdrop { animation: none; } }
`;

const ICON = `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`;

function hexToTriplet(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  const n = parseInt(m ? m[1] : '74deb0', 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

export class BlockOverlay {
  private host: HTMLElement | null = null;
  private root: ShadowRoot | null = null;
  private timer: number | undefined;
  private info: OverlayInfo | null = null;

  constructor(private readonly actions: OverlayActions) {}

  get visible() {
    return !!this.host?.isConnected;
  }

  /** The overlay's host element (events inside it are allowed through). */
  contains(node: EventTarget | null) {
    return !!this.host && node instanceof Node && this.host.contains(node);
  }

  show(info: OverlayInfo) {
    const changed = !this.info || JSON.stringify(this.info) !== JSON.stringify(info);
    this.info = info;
    if (!this.host) {
      this.host = document.createElement(info.site === 'YouTube' ? 'dayframe-shorts-block' : 'dayframe-reels-block');
      this.root = this.host.attachShadow({ mode: 'closed' });
    }
    if (changed || !this.root!.childElementCount) this.render(info);
    if (!this.host.isConnected) {
      (document.documentElement ?? document).appendChild(this.host);
      this.root!.querySelector<HTMLButtonElement>('.primary')?.focus();
    }
    if (this.timer === undefined) {
      this.tick();
      this.timer = window.setInterval(() => this.tick(), 1000);
    }
  }

  hide() {
    window.clearInterval(this.timer);
    this.timer = undefined;
    this.host?.remove();
  }

  private tick() {
    const left = nextMidnight(Date.now()) - Date.now();
    const el = this.root?.querySelector('time');
    if (el) el.textContent = formatResetCountdown(left);
    // When the clock passes midnight the next midnight is ~24h away again.
    if (left > 86_390_000 || left <= 0) this.actions.onReset();
  }

  private render({ kind, count, limit, usedMin, limitMin, noun, site, userName, accent }: OverlayInfo) {
    const root = this.root!;
    const isTime = kind === 'time';
    const used = isTime ? usedMin : count;
    const max = isTime ? limitMin : limit;
    const pct = Math.min(100, Math.round((used / Math.max(1, max)) * 100));
    const name = userName.trim();
    root.innerHTML = '';
    const style = document.createElement('style');
    style.textContent = CSS;
    const wrap = document.createElement('div');
    wrap.className = 'backdrop';
    wrap.style.setProperty('--accent', hexToTriplet(accent));
    wrap.setAttribute('role', 'alertdialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'df-title');
    wrap.setAttribute('aria-describedby', 'df-sub');
    wrap.innerHTML = `
      <div class="card">
        <div class="badge">${ICON}</div>
        <h1 id="df-title"></h1>
        <p class="sub" id="df-sub"></p>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${Math.min(used, max)}" aria-label="Used today">
          <div class="bar" style="width:${pct}%"></div>
        </div>
        <div class="meta"><span>0</span><span class="max"></span></div>
        <div class="reset"><span>Your allowance resets in</span><time aria-live="off">--:--:--</time></div>
        <p class="goal"></p>
        <div class="actions">
          <button type="button" class="primary">Open Dayframe dashboard</button>
          <button type="button" class="ghost"></button>
        </div>
      </div>`;
    // All text is set via textContent, never HTML.
    wrap.querySelector('#df-title')!.textContent = isTime ? `Daily ${noun} time limit reached` : `Daily ${noun} limit reached`;
    wrap.querySelector('.max')!.textContent = isTime ? `${limitMin} min` : `${limit} ${noun}`;
    wrap.querySelector('.ghost')!.textContent = site === 'YouTube' ? 'Continue to regular YouTube' : `Continue to ${site}`;
    const sub = wrap.querySelector('.sub')!;
    sub.append("You've watched ");
    const b = document.createElement('b');
    b.textContent = isTime ? `${usedMin} of ${limitMin} minutes` : `${count} of ${limit}`;
    sub.append(b, isTime ? ` of ${noun} today.` : ` ${noun} today.`);
    wrap.querySelector('.goal')!.textContent = name ? `Time to focus on your goals, ${name}!` : 'Time to focus on your goals!';
    wrap.querySelector('.primary')!.addEventListener('click', () => this.actions.openDashboard());
    wrap.querySelector('.ghost')!.addEventListener('click', () => this.actions.continueToYouTube());
    root.append(style, wrap);
  }
}
