/**
 * Website restriction evaluator. Combines every restriction system (Deep Work focus,
 * Task-to-Unlock, daily site time limits) into a list of blocks. All applicable active
 * restrictions are enforced: a site is blocked if any system blocks it, and an allowlist
 * or temporary exception only lifts the system it belongs to (never a strict one).
 *
 * Pure: the service worker compiles the result into declarativeNetRequest rules, and the
 * blocking page evaluates it for its own host to explain why and when it unlocks.
 */
import type { AppData, DateKey, TempAllow } from '../types';
import { isFocusBlocking } from './focus';
import { effectiveBox } from './strict';
import { unlockStatus } from './unlock';
import { matchDomainList, matchesDomain } from './domains';
import { usageForDomain } from './screentime';

export type BlockKind = 'focus' | 'unlock' | 'limit';

export interface Block {
  kind: BlockKind;
  /** Domains this system blocks (subdomains included). */
  domains: string[];
  /** Subdomains exempted from this system only (Deep Work allowlist). */
  excluded: string[];
  strict: boolean;
}

export interface EnforcementInput {
  settings: AppData['settings'];
  pomodoro: AppData['pomodoro'];
  tasks: AppData['tasks'];
  templates: AppData['templates'];
  habits: AppData['habits'];
  stats: AppData['stats'];
  allowances: TempAllow[];
  /** Screen time today, ms per host. */
  usageToday: Record<string, number>;
  now: number;
  today: DateKey;
}

export function activeAllowances(list: TempAllow[], now: number): TempAllow[] {
  return list.filter((a) => a.until > now);
}

export function computeBlocks(input: EnforcementInput): Block[] {
  const { settings, pomodoro, now, today } = input;
  const allowed = activeAllowances(input.allowances, now).map((a) => a.domain);
  const blocks: Block[] = [];

  const lift = (domains: string[], strict: boolean) => (strict ? domains : domains.filter((d) => !allowed.includes(d)));

  if (isFocusBlocking(pomodoro, settings.focus)) {
    const allow = settings.focus.allowlist;
    // An allowlisted domain is never blocked by focus; allowlisted subdomains become exclusions.
    const domains = settings.focus.blocklist.filter((d) => !allow.some((a) => matchesDomain(d, a)));
    const excluded = allow.filter((a) => domains.some((d) => a !== d && matchesDomain(a, d)));
    const strict = pomodoro.strict;
    const list = lift(domains, strict);
    if (list.length) blocks.push({ kind: 'focus', domains: list, excluded, strict });
  }

  const unlock = effectiveBox(settings.unlock, today);
  if (unlock.value.enabled && unlock.value.sites.length) {
    const status = unlockStatus(unlock.value, input.tasks, input.stats, today, input.templates, input.habits);
    const list = lift(unlock.value.sites, unlock.strict);
    if (!status.unlocked && list.length) blocks.push({ kind: 'unlock', domains: list, excluded: [], strict: unlock.strict });
  }

  const limits = effectiveBox(settings.limits, today);
  if (limits.value.enabled) {
    const over = limits.value.sites.filter((s) => usageForDomain(input.usageToday, s.domain) >= s.minutes * 60_000).map((s) => s.domain);
    const list = lift(over, limits.strict);
    if (list.length) blocks.push({ kind: 'limit', domains: list, excluded: [], strict: limits.strict });
  }
  return blocks;
}

/** Blocks that apply to a page host, with the matching list entry. */
export function blocksForHost(host: string, blocks: Block[]): { block: Block; domain: string }[] {
  const out: { block: Block; domain: string }[] = [];
  for (const b of blocks) {
    if (b.excluded.some((e) => matchesDomain(host, e))) continue;
    const domain = matchDomainList(host, b.domains);
    if (domain) out.push({ block: b, domain });
  }
  return out;
}

export interface DnrOptions {
  /** chrome-extension://<id>/blocked.html */
  blockedPage: string;
  /** Whether the extension has host access to the domain (needed for redirects). */
  canRedirect: (domain: string) => boolean;
}

/** Compiles blocks into declarativeNetRequest dynamic rules (ids 1..n). */
export function buildDnrRules(blocks: Block[], opts: DnrOptions): chrome.declarativeNetRequest.Rule[] {
  const rules: chrome.declarativeNetRequest.Rule[] = [];
  let id = 1;
  for (const b of blocks) {
    const redirect = b.domains.filter((d) => opts.canRedirect(d));
    const plain = b.domains.filter((d) => !opts.canRedirect(d));
    const base = {
      resourceTypes: ['main_frame'] as chrome.declarativeNetRequest.ResourceType[],
      ...(b.excluded.length ? { excludedRequestDomains: b.excluded } : {}),
    };
    if (redirect.length)
      rules.push({
        id: id++,
        priority: 1,
        condition: { ...base, requestDomains: redirect, regexFilter: '^https?://.*$' },
        action: { type: 'redirect' as chrome.declarativeNetRequest.RuleActionType, redirect: { regexSubstitution: `${opts.blockedPage}#\\0` } },
      });
    // Without host access a redirect can't apply, so fall back to the browser's block page.
    if (plain.length)
      rules.push({
        id: id++,
        priority: 1,
        condition: { ...base, requestDomains: plain },
        action: { type: 'block' as chrome.declarativeNetRequest.RuleActionType },
      });
  }
  return rules;
}

export const BLOCK_LABEL: Record<BlockKind, string> = {
  focus: 'Deep Work session',
  unlock: 'Task-to-Unlock',
  limit: 'Daily time limit',
};
