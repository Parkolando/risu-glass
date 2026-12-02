import { RegexScript } from '../types';
import { CbsContext, parseCbs } from './cbs';

export type RegexStage = 'editinput' | 'editoutput' | 'editprocess' | 'editdisplay' | 'edittrans';

function sanitizeFlags(flag?: string, ableFlag?: boolean): string {
  if (!ableFlag || !flag) return 'g';
  const allowed = new Set(['g', 'i', 'm', 's', 'u']);
  const deduped = Array.from(new Set(flag.split('').filter((c) => allowed.has(c)))).join('');
  return deduped || 'g';
}

/**
 * Applies all matching RisuAI customscripts for the given pipeline stage.
 */
export function runRegexScripts(
  text: string,
  scripts: RegexScript[],
  stage: RegexStage,
  cbsCtx?: CbsContext
): string {
  let result = text;

  for (const script of scripts) {
    if (!script || script.type !== stage || !script.in) continue;

    try {
      const patternStr = cbsCtx ? parseCbs(script.in, { ...cbsCtx, readOnly: true }) : script.in;
      const flags = sanitizeFlags(script.flag, script.ableFlag);
      const regex = new RegExp(patternStr, flags);

      const replacement = (script.out ?? '').replace(/\$(\$|&|`|\'|\d+)/g, (m) => m);
      result = result.replace(regex, (...args) => {
        // Reconstruct JS replacement semantics + CBS evaluation on output
        const match = args[0] as string;
        const groups = args.slice(1, -2) as (string | undefined)[];
        let out = replacement.replace(/\$\$|\$&|\$(\d+)/g, (token, numStr) => {
          if (token === '$$') return '$';
          if (token === '$&') return match;
          const idx = parseInt(numStr, 10) - 1;
          return groups[idx] ?? '';
        });
        if (cbsCtx) {
          out = parseCbs(out, cbsCtx);
        }
        return out;
      });
    } catch {
      // Skip malformed user regex safely without crashing chat
    }
  }

  return result;
}
