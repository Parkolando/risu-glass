import { CharacterCard, ChatSession, Persona, RisuModule } from '../types';

export interface CbsContext {
  charName: string;
  userName: string;
  character?: CharacterCard;
  chat?: ChatSession;
  persona?: Persona;
  modules?: RisuModule[];
  vars: Record<string, string>;
  globalVars?: Record<string, string>;
  slotValue?: string;
  assetMap?: Record<string, string>;
  /** Set true in read-only contexts (e.g. display preview) to avoid mutating vars */
  readOnly?: boolean;
}

function evalSimpleMath(expr: string): string {
  const cleaned = expr.replace(/[^0-9+\-*/().%\s]/g, '').trim();
  if (!cleaned) return '0';
  try {
    // Restricted arithmetic evaluator (only digits and math operators allowed above)
    const result = Function(`"use strict"; return (${cleaned});`)();
    if (typeof result === 'number' && Number.isFinite(result)) {
      return Number.isInteger(result) ? String(result) : String(Number(result.toFixed(4)));
    }
    return '0';
  } catch {
    return '0';
  }
}

function isTruthy(val: string): boolean {
  const trimmed = val.trim().toLowerCase();
  return trimmed !== '' && trimmed !== '0' && trimmed !== 'false' && trimmed !== 'null' && trimmed !== 'undefined';
}

function resolveAssetUri(name: string, ctx: CbsContext): string {
  const key = name.trim();
  if (ctx.assetMap?.[key]) return ctx.assetMap[key];
  if (ctx.character) {
    const foundAdd = ctx.character.additionalAssets.find(
      ([n]) => n === key || n.replace(/\.[^.]+$/, '') === key
    );
    if (foundAdd) return foundAdd[1];
    const foundEmo = ctx.character.emotionImages.find(([n]) => n === key);
    if (foundEmo) return foundEmo[1];
  }
  if (ctx.modules) {
    for (const mod of ctx.modules) {
      if (!mod.enabled) continue;
      const found = mod.assets?.find(([n]) => n === key || n.replace(/\.[^.]+$/, '') === key);
      if (found) return found[1];
    }
  }
  return '';
}

function evaluateSingleMacro(rawInner: string, ctx: CbsContext): string | null {
  const trimmed = rawInner.trim();
  if (!trimmed) return '';

  // Comments: {{// ...}}
  if (trimmed.startsWith('//')) return '';

  // Math: {{? 1 + 2}}
  if (trimmed.startsWith('?')) {
    return evalSimpleMath(trimmed.slice(1));
  }

  const parts = rawInner.split('::');
  const cmd = parts[0].trim().toLowerCase();
  const arg1 = parts[1] ?? '';
  const arg2 = parts[2] ?? '';

  switch (cmd) {
    case 'char':
    case 'bot':
      return ctx.charName;
    case 'user':
      return ctx.userName;
    case 'slot':
      return ctx.slotValue ?? '';
    case 'persona':
    case 'user_persona':
      return ctx.persona?.personaPrompt ?? '';
    case 'description':
    case 'char_desc':
      return ctx.character?.desc ?? '';
    case 'personality':
      return ctx.character?.personality ?? '';
    case 'scenario':
      return ctx.character?.scenario ?? '';
    case 'first_msg':
    case 'firstmessage':
      return ctx.character?.firstMessage ?? '';
    case 'chat_index':
      return String(ctx.chat?.messages.length ?? 0);
    case 'lastmessage': {
      const msgs = ctx.chat?.messages ?? [];
      return msgs.length ? msgs[msgs.length - 1].data : '';
    }
    case 'lastusermessage': {
      const msgs = ctx.chat?.messages ?? [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].role === 'user') return msgs[i].data;
      }
      return '';
    }
    case 'lastcharmessage': {
      const msgs = ctx.chat?.messages ?? [];
      for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].role === 'char') return msgs[i].data;
      }
      return '';
    }
    case 'date':
      return new Date().toISOString().slice(0, 10);
    case 'time':
      return new Date().toTimeString().slice(0, 8);
    case 'newline':
    case 'br':
      return '\n';
    case 'getvar': {
      const k = arg1.trim();
      return ctx.vars[k] ?? 'null';
    }
    case 'getglobalvar': {
      const k = arg1.trim();
      return ctx.globalVars?.[k] ?? 'null';
    }
    case 'setvar': {
      const k = arg1.trim();
      if (!ctx.readOnly && k) {
        ctx.vars[k] = arg2;
      }
      return '';
    }
    case 'addvar': {
      const k = arg1.trim();
      const current = Number(ctx.vars[k] ?? 0);
      const delta = Number(arg2 ?? 0);
      if (!ctx.readOnly && k) {
        ctx.vars[k] = String((Number.isFinite(current) ? current : 0) + (Number.isFinite(delta) ? delta : 0));
      }
      return '';
    }
    case 'setdefaultvar': {
      const k = arg1.trim();
      if (!ctx.readOnly && k && !(k in ctx.vars)) {
        ctx.vars[k] = arg2;
      }
      return '';
    }
    case 'equal':
      return arg1.trim() === arg2.trim() ? '1' : '0';
    case 'not_equal':
      return arg1.trim() !== arg2.trim() ? '1' : '0';
    case 'greater':
      return Number(arg1) > Number(arg2) ? '1' : '0';
    case 'greater_equal':
      return Number(arg1) >= Number(arg2) ? '1' : '0';
    case 'less':
      return Number(arg1) < Number(arg2) ? '1' : '0';
    case 'less_equal':
      return Number(arg1) <= Number(arg2) ? '1' : '0';
    case 'and':
      return isTruthy(arg1) && isTruthy(arg2) ? '1' : '0';
    case 'or':
      return isTruthy(arg1) || isTruthy(arg2) ? '1' : '0';
    case 'not':
      return isTruthy(arg1) ? '0' : '1';
    case 'random': {
      const choices = parts.slice(1);
      if (!choices.length) return '';
      return choices[Math.floor(Math.random() * choices.length)];
    }
    case 'roll': {
      const max = Math.max(1, parseInt(arg1, 10) || 6);
      return String(Math.floor(Math.random() * max) + 1);
    }
    case 'calc':
      return evalSimpleMath(arg1);
    case 'raw': {
      return resolveAssetUri(arg1, ctx);
    }
    case 'img':
    case 'image':
    case 'emotion': {
      const uri = resolveAssetUri(arg1, ctx);
      if (!uri) return '';
      return `<img src="${uri}" alt="${arg1.trim().replace(/"/g, '&quot;')}" style="max-width:100%;border-radius:12px;" />`;
    }
    case 'assetlist': {
      const names: string[] = [];
      ctx.character?.additionalAssets.forEach(([n]) => names.push(n));
      ctx.character?.emotionImages.forEach(([n]) => names.push(n));
      return names.join(', ');
    }
    default:
      return null;
  }
}

function processConditionals(text: string, ctx: CbsContext): string {
  // Handle {{#if COND}}...{{:else}}...{{/if}} only once inner macros inside COND are resolved
  const blockRe = /\{\{#(if|if_pure)\s+([^{}]*)\}\}([\s\S]*?)\{\{\/(?:if|if_pure)?\}\}/i;
  let result = text;
  let safety = 0;

  while (safety++ < 64) {
    const match = blockRe.exec(result);
    if (!match) break;
    const [full, , rawCond, body] = match;
    const condEvaluated = parseCbs(rawCond, ctx);
    const elseSplit = body.split(/\{\{:else\}\}/i);
    const replacement = isTruthy(condEvaluated) ? elseSplit[0] : elseSplit[1] ?? '';
    result = result.slice(0, match.index) + replacement + result.slice(match.index + full.length);
  }
  return result;
}

/**
 * Evaluates RisuAI Curly Braced Syntax (CBS) including nested macros and conditionals.
 */
export function parseCbs(input: string, ctx: CbsContext): string {
  if (!input || !input.includes('{{')) {
    return input
      .replace(/<char>/gi, ctx.charName)
      .replace(/<user>/gi, ctx.userName);
  }

  // First normalize legacy angle placeholders
  let text = input
    .replace(/<char>/gi, ctx.charName)
    .replace(/<user>/gi, ctx.userName);

  // Resolve innermost non-block {{...}} macros iteratively so nested expressions like
  // {{equal::{{getvar::mood}}::happy}} work cleanly before {{#if ...}} runs.
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    text = text.replace(/\{\{([^{}]*)\}\}/g, (full, inner: string) => {
      const trimmed = inner.trim();
      if (trimmed.startsWith('#') || trimmed.startsWith('/') || trimmed.startsWith(':')) {
        return full;
      }
      const evaluated = evaluateSingleMacro(inner, ctx);
      if (evaluated === null) return full;
      changed = true;
      return evaluated;
    });

    const afterCond = processConditionals(text, ctx);
    if (afterCond !== text) {
      text = afterCond;
      changed = true;
    }

    if (!changed) break;
  }

  return text;
}
