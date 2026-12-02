import { ChatMessage, LoreBookEntry } from '../types';
import { CbsContext, parseCbs } from './cbs';

export interface LoreActivationOptions {
  scanDepth?: number;
  recursiveScanning?: boolean;
  maxRecursionDepth?: number;
  maxCharBudget?: number;
  cbsCtx?: CbsContext;
  /** Deterministic roll override for tests (0..100) */
  rng?: () => number;
}

function splitKeys(raw: string): string[] {
  return raw
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

function matchesSingleKey(
  haystack: string,
  key: string,
  useRegex: boolean,
  caseSensitive: boolean
): boolean {
  if (!key) return false;
  if (useRegex) {
    try {
      const re = new RegExp(key, caseSensitive ? '' : 'i');
      return re.test(haystack);
    } catch {
      return false;
    }
  }
  if (caseSensitive) {
    return haystack.includes(key);
  }
  return haystack.toLowerCase().includes(key.toLowerCase());
}

function entryMatchesText(entry: LoreBookEntry, text: string): boolean {
  if (entry.mode === 'folder') return false;
  if (entry.alwaysActive || entry.mode === 'constant') return true;

  const primaryKeys = splitKeys(entry.key);
  if (!primaryKeys.length) return false;

  const caseSensitive = Boolean(entry.extentions?.risu_case_sensitive);
  const useRegex = Boolean(entry.useRegex);

  const primaryMatched = primaryKeys.some((k) =>
    matchesSingleKey(text, k, useRegex, caseSensitive)
  );
  if (!primaryMatched) return false;

  if (entry.selective && entry.secondkey.trim()) {
    const secondaryKeys = splitKeys(entry.secondkey);
    if (secondaryKeys.length) {
      const secondaryMatched = secondaryKeys.some((k) =>
        matchesSingleKey(text, k, useRegex, caseSensitive)
      );
      if (!secondaryMatched) return false;
    }
  }

  return true;
}

/**
 * Activates matching LoreBook entries from character global lore, chat local lore,
 * and enabled RisuModules, sorted by `insertorder` (descending) just like RisuAI.
 */
export function activateLorebooks(
  entries: LoreBookEntry[],
  messages: ChatMessage[],
  options: LoreActivationOptions = {}
): LoreBookEntry[] {
  const scanDepth = options.scanDepth ?? 8;
  const recursive = options.recursiveScanning ?? true;
  const maxRecursion = options.maxRecursionDepth ?? 3;
  const maxCharBudget = options.maxCharBudget ?? 24000;
  const rng = options.rng ?? (() => Math.random() * 100);

  const recentText = messages
    .slice(-Math.max(1, scanDepth))
    .map((m) => m.data)
    .join('\n');

  const activatedSet = new Set<LoreBookEntry>();
  let scanCorpus = recentText;

  const passes = recursive ? maxRecursion : 1;
  for (let pass = 0; pass < passes; pass++) {
    let addedThisPass = 0;
    for (const entry of entries) {
      if (activatedSet.has(entry) || !entry.content?.trim()) continue;
      if (!entryMatchesText(entry, scanCorpus)) continue;

      if (typeof entry.activationPercent === 'number' && entry.activationPercent < 100) {
        if (rng() > entry.activationPercent) continue;
      }

      activatedSet.add(entry);
      scanCorpus += `\n${entry.content}`;
      addedThisPass++;
    }
    if (addedThisPass === 0) break;
  }

  // Sort by insertorder descending (higher insertorder placed earlier/stronger, matching RisuAI)
  const sorted = Array.from(activatedSet).sort(
    (a, b) => (b.insertorder ?? 0) - (a.insertorder ?? 0)
  );

  // Respect rough character budget while keeping constant entries prioritized
  const finalEntries: LoreBookEntry[] = [];
  let usedChars = 0;
  for (const entry of sorted) {
    const renderedContent = options.cbsCtx
      ? parseCbs(entry.content, options.cbsCtx)
      : entry.content;
    if (usedChars + renderedContent.length > maxCharBudget && finalEntries.length > 0) {
      continue;
    }
    usedChars += renderedContent.length;
    finalEntries.push({ ...entry, content: renderedContent });
  }

  return finalEntries;
}
