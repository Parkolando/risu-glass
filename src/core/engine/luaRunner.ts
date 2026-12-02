import type * as FengariNS from 'fengari';
import { CharacterCard, ChatSession, Persona, RisuModule, TriggerScript } from '../types';
import { parseCbs } from './cbs';
import { generateId } from '../formats/binary';

let cachedFengari: typeof FengariNS | null = null;
function loadFengari(): typeof FengariNS {
  if (!cachedFengari) {
    // Lazy-loaded so startup never blocks or crashes if a JS runtime lacks Node globals
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedFengari = require('fengari') as typeof FengariNS;
  }
  return cachedFengari;
}

export type LuaTriggerEvent = 'start' | 'input' | 'output' | 'manual' | 'display';

export interface LuaExecutionContext {
  character: CharacterCard;
  chat: ChatSession;
  persona: Persona;
  modules: RisuModule[];
  globalVars?: Record<string, string>;
  data?: string;
}

export interface LuaExecutionResult {
  stopSending: boolean;
  alerts: string[];
  data: string;
  errors: string[];
}

function pushJsValue(f: typeof FengariNS, L: unknown, value: unknown): void {
  const { lua, to_luastring } = f;
  if (value === null || value === undefined) {
    lua.lua_pushnil(L);
  } else if (typeof value === 'boolean') {
    lua.lua_pushboolean(L, value);
  } else if (typeof value === 'number') {
    lua.lua_pushnumber(L, value);
  } else if (typeof value === 'string') {
    lua.lua_pushstring(L, to_luastring(value));
  } else if (Array.isArray(value)) {
    lua.lua_newtable(L);
    value.forEach((item, index) => {
      pushJsValue(f, L, item);
      lua.lua_rawseti(L, -2, index + 1);
    });
  } else if (typeof value === 'object') {
    lua.lua_newtable(L);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      pushJsValue(f, L, v);
      lua.lua_setfield(L, -2, to_luastring(k));
    }
  } else {
    lua.lua_pushstring(L, to_luastring(String(value)));
  }
}

function readArgString(f: typeof FengariNS, L: unknown, idx: number): string {
  const { lua } = f;
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TSTRING || t === lua.LUA_TNUMBER) {
    return lua.lua_tojsstring(L, idx) ?? '';
  }
  if (t === lua.LUA_TBOOLEAN) {
    return lua.lua_toboolean(L, idx) ? 'true' : 'false';
  }
  return '';
}

function registerFn(f: typeof FengariNS, L: unknown, name: string, fn: (L: unknown) => number): void {
  f.lua.lua_pushjsfunction(L, fn);
  f.lua.lua_setglobal(L, f.to_luastring(name));
}

function openSafeLuaLibs(f: typeof FengariNS, L: unknown): void {
  const { lauxlib, lua, lualib, to_luastring } = f;
  const safeLibs: Array<[string, unknown]> = [
    ['_G', lualib.luaopen_base],
    ['coroutine', lualib.luaopen_coroutine],
    ['table', lualib.luaopen_table],
    ['string', lualib.luaopen_string],
    ['utf8', lualib.luaopen_utf8],
    ['math', lualib.luaopen_math],
  ];
  for (const [name, loader] of safeLibs) {
    lauxlib.luaL_requiref(L, to_luastring(name), loader, 1);
    lua.lua_pop(L, 1);
  }
  // Remove file-loading globals and replace print with a safe no-op
  for (const blocked of ['dofile', 'loadfile']) {
    lua.lua_pushnil(L);
    lua.lua_setglobal(L, to_luastring(blocked));
  }
  registerFn(f, L, 'print', () => 0);
}

/**
 * Extracts Lua source code from RisuAI triggerscript entries matching the event type.
 */
export function collectLuaScripts(
  triggers: TriggerScript[],
  event: LuaTriggerEvent
): string[] {
  const scripts: string[] = [];
  for (const trigger of triggers) {
    if (!trigger) continue;
    // RisuAI Lua triggers may be stored under type 'start' (defining onInput/onOutput handlers)
    // or directly matching the event type.
    if (trigger.type !== event && trigger.type !== 'start') continue;
    for (const eff of trigger.effect ?? []) {
      if ((eff.type === 'triggerlua' || eff.type === 'triggercode') && typeof eff.code === 'string' && eff.code.trim()) {
        scripts.push(eff.code);
      }
    }
  }
  return scripts;
}

/**
 * Executes a single Lua trigger script inside a fresh sandboxed Lua 5.3 state (fengari)
 * with RisuAI-compatible helper APIs.
 */
export function runLuaScript(
  code: string,
  event: LuaTriggerEvent,
  ctx: LuaExecutionContext
): LuaExecutionResult {
  const result: LuaExecutionResult = {
    stopSending: false,
    alerts: [],
    data: ctx.data ?? '',
    errors: [],
  };

  let f: typeof FengariNS;
  try {
    f = loadFengari();
  } catch (err) {
    result.errors.push(`Lua engine unavailable: ${err instanceof Error ? err.message : String(err)}`);
    return result;
  }

  const { lauxlib, lua, to_luastring } = f;
  const L = lauxlib.luaL_newstate();
  openSafeLuaLibs(f, L);

  const triggerId = 'risuglass_trigger';

  // RisuAI Lua API bindings (signature: fn(triggerId, ...args))
  registerFn(f, L, 'getChatVar', (state) => {
    const key = readArgString(f, state, 2);
    const val = ctx.chat.scriptState[key] ?? 'null';
    lua.lua_pushstring(state, to_luastring(val));
    return 1;
  });

  registerFn(f, L, 'setChatVar', (state) => {
    const key = readArgString(f, state, 2);
    const val = readArgString(f, state, 3);
    if (key) {
      ctx.chat.scriptState[key] = val;
    }
    return 0;
  });

  registerFn(f, L, 'getGlobalVar', (state) => {
    const key = readArgString(f, state, 2);
    const val = ctx.globalVars?.[key] ?? 'null';
    lua.lua_pushstring(state, to_luastring(val));
    return 1;
  });

  registerFn(f, L, 'stopChat', () => {
    result.stopSending = true;
    return 0;
  });

  registerFn(f, L, 'alertNormal', (state) => {
    result.alerts.push(readArgString(f, state, 2));
    return 0;
  });

  registerFn(f, L, 'alertError', (state) => {
    result.alerts.push(`Error: ${readArgString(f, state, 2)}`);
    return 0;
  });

  registerFn(f, L, 'getChatLength', (state) => {
    lua.lua_pushinteger(state, ctx.chat.messages.length);
    return 1;
  });

  registerFn(f, L, 'getChat', (state) => {
    const rawIdx = lua.lua_tointeger(state, 2);
    const idx = rawIdx < 0 ? ctx.chat.messages.length + rawIdx : rawIdx;
    const msg = ctx.chat.messages[idx];
    if (!msg) {
      lua.lua_pushnil(state);
    } else {
      pushJsValue(f, state, { role: msg.role, data: msg.data, time: msg.time ?? 0 });
    }
    return 1;
  });

  registerFn(f, L, 'getFullChat', (state) => {
    pushJsValue(
      f,
      state,
      ctx.chat.messages.map((m) => ({ role: m.role, data: m.data }))
    );
    return 1;
  });

  registerFn(f, L, 'setChat', (state) => {
    const rawIdx = lua.lua_tointeger(state, 2);
    const val = readArgString(f, state, 3);
    const idx = rawIdx < 0 ? ctx.chat.messages.length + rawIdx : rawIdx;
    if (ctx.chat.messages[idx]) {
      ctx.chat.messages[idx].data = val;
    }
    return 0;
  });

  registerFn(f, L, 'addChat', (state) => {
    const roleRaw = readArgString(f, state, 2);
    const val = readArgString(f, state, 3);
    const role = roleRaw === 'user' ? 'user' : roleRaw === 'system' ? 'system' : 'char';
    ctx.chat.messages.push({
      id: generateId('msg'),
      role,
      data: val,
      time: Date.now(),
    });
    return 0;
  });

  registerFn(f, L, 'removeChat', (state) => {
    const rawIdx = lua.lua_tointeger(state, 2);
    const idx = rawIdx < 0 ? ctx.chat.messages.length + rawIdx : rawIdx;
    if (idx >= 0 && idx < ctx.chat.messages.length) {
      ctx.chat.messages.splice(idx, 1);
    }
    return 0;
  });

  registerFn(f, L, 'getCharacterDesc', (state) => {
    lua.lua_pushstring(state, to_luastring(ctx.character.desc ?? ''));
    return 1;
  });

  registerFn(f, L, 'setCharacterDesc', (state) => {
    ctx.character.desc = readArgString(f, state, 2);
    return 0;
  });

  registerFn(f, L, 'getPersonaDesc', (state) => {
    lua.lua_pushstring(state, to_luastring(ctx.persona.personaPrompt ?? ''));
    return 1;
  });

  registerFn(f, L, 'getCharacterLastMessage', (state) => {
    for (let i = ctx.chat.messages.length - 1; i >= 0; i--) {
      if (ctx.chat.messages[i].role === 'char') {
        lua.lua_pushstring(state, to_luastring(ctx.chat.messages[i].data));
        return 1;
      }
    }
    lua.lua_pushnil(state);
    return 1;
  });

  registerFn(f, L, 'getUserLastMessage', (state) => {
    for (let i = ctx.chat.messages.length - 1; i >= 0; i--) {
      if (ctx.chat.messages[i].role === 'user') {
        lua.lua_pushstring(state, to_luastring(ctx.chat.messages[i].data));
        return 1;
      }
    }
    lua.lua_pushnil(state);
    return 1;
  });

  registerFn(f, L, 'getLoreBooks', (state) => {
    const search = readArgString(f, state, 2).toLowerCase();
    const all = [
      ...ctx.character.globalLore,
      ...ctx.chat.localLore,
      ...ctx.modules.filter((m) => m.enabled).flatMap((m) => m.lorebook ?? []),
    ];
    const matched = search
      ? all.filter((l) => l.comment.toLowerCase().includes(search) || l.key.toLowerCase().includes(search))
      : all;
    pushJsValue(
      f,
      state,
      matched.map((l) => ({
        key: l.key,
        comment: l.comment,
        content: l.content,
        alwaysActive: l.alwaysActive,
        insertorder: l.insertorder,
      }))
    );
    return 1;
  });

  registerFn(f, L, 'cbs', (state) => {
    const raw = readArgString(f, state, 2);
    const parsed = parseCbs(raw, {
      charName: ctx.character.name,
      userName: ctx.persona.name || 'User',
      character: ctx.character,
      chat: ctx.chat,
      persona: ctx.persona,
      modules: ctx.modules,
      vars: ctx.chat.scriptState,
      globalVars: ctx.globalVars,
    });
    lua.lua_pushstring(state, to_luastring(parsed));
    return 1;
  });

  // Load script chunk
  const loadStatus = lauxlib.luaL_dostring(L, to_luastring(code));
  if (loadStatus !== lua.LUA_OK) {
    const errMsg = lua.lua_tojsstring(L, -1) ?? 'Lua load error';
    result.errors.push(errMsg);
    lua.lua_pop(L, 1);
    return result;
  }

  // Invoke matching RisuAI lifecycle callback if defined
  const callbackMap: Record<LuaTriggerEvent, string> = {
    start: 'onStart',
    input: 'onInput',
    output: 'onOutput',
    manual: 'onButtonClick',
    display: 'onDisplay',
  };
  const fnName = callbackMap[event];
  const fnType = lua.lua_getglobal(L, to_luastring(fnName));
  if (fnType === lua.LUA_TFUNCTION) {
    lua.lua_pushstring(L, to_luastring(triggerId));
    if (event === 'display' || event === 'manual') {
      lua.lua_pushstring(L, to_luastring(result.data));
      const callStatus = lua.lua_pcall(L, 2, 1, 0);
      if (callStatus !== lua.LUA_OK) {
        result.errors.push(lua.lua_tojsstring(L, -1) ?? `Lua ${fnName} runtime error`);
        lua.lua_pop(L, 1);
      } else {
        if (lua.lua_type(L, -1) === lua.LUA_TSTRING) {
          result.data = lua.lua_tojsstring(L, -1) ?? result.data;
        }
        lua.lua_pop(L, 1);
      }
    } else {
      const callStatus = lua.lua_pcall(L, 1, 0, 0);
      if (callStatus !== lua.LUA_OK) {
        result.errors.push(lua.lua_tojsstring(L, -1) ?? `Lua ${fnName} runtime error`);
        lua.lua_pop(L, 1);
      }
    }
  } else {
    lua.lua_pop(L, 1);
  }

  return result;
}

/**
 * Runs all Lua triggers from the character and enabled modules for a lifecycle event.
 */
export function runAllLuaTriggers(
  event: LuaTriggerEvent,
  ctx: LuaExecutionContext
): LuaExecutionResult {
  const allTriggers: TriggerScript[] = [
    ...ctx.character.triggerscript,
    ...ctx.modules.filter((m) => m.enabled).flatMap((m) => m.trigger ?? []),
  ];

  const scripts = collectLuaScripts(allTriggers, event);
  const aggregate: LuaExecutionResult = {
    stopSending: false,
    alerts: [],
    data: ctx.data ?? '',
    errors: [],
  };

  for (const script of scripts) {
    const res = runLuaScript(script, event, { ...ctx, data: aggregate.data });
    if (res.stopSending) aggregate.stopSending = true;
    aggregate.alerts.push(...res.alerts);
    aggregate.errors.push(...res.errors);
    aggregate.data = res.data;
    if (aggregate.stopSending) break;
  }

  return aggregate;
}
