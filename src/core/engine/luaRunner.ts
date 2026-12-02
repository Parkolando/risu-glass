import { lauxlib, lua, lualib, to_luastring } from 'fengari';
import { CharacterCard, ChatSession, Persona, RisuModule, TriggerScript } from '../types';
import { parseCbs } from './cbs';
import { generateId } from '../formats/binary';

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

function pushJsValue(L: unknown, value: unknown): void {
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
      pushJsValue(L, item);
      lua.lua_rawseti(L, -2, index + 1);
    });
  } else if (typeof value === 'object') {
    lua.lua_newtable(L);
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      pushJsValue(L, v);
      lua.lua_setfield(L, -2, to_luastring(k));
    }
  } else {
    lua.lua_pushstring(L, to_luastring(String(value)));
  }
}

function readArgString(L: unknown, idx: number): string {
  const t = lua.lua_type(L, idx);
  if (t === lua.LUA_TSTRING || t === lua.LUA_TNUMBER) {
    return lua.lua_tojsstring(L, idx) ?? '';
  }
  if (t === lua.LUA_TBOOLEAN) {
    return lua.lua_toboolean(L, idx) ? 'true' : 'false';
  }
  return '';
}

function registerFn(L: unknown, name: string, fn: (L: unknown) => number): void {
  lua.lua_pushjsfunction(L, fn);
  lua.lua_setglobal(L, to_luastring(name));
}

function sandboxLuaEnvironment(L: unknown): void {
  // Remove dangerous OS/IO/package functions for mobile safety
  const blocked = ['os', 'io', 'package', 'dofile', 'loadfile'];
  for (const name of blocked) {
    lua.lua_pushnil(L);
    lua.lua_setglobal(L, to_luastring(name));
  }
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

  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  sandboxLuaEnvironment(L);

  const triggerId = 'risuglass_trigger';

  // RisuAI Lua API bindings (signature: fn(triggerId, ...args))
  registerFn(L, 'getChatVar', (state) => {
    const key = readArgString(state, 2);
    const val = ctx.chat.scriptState[key] ?? 'null';
    lua.lua_pushstring(state, to_luastring(val));
    return 1;
  });

  registerFn(L, 'setChatVar', (state) => {
    const key = readArgString(state, 2);
    const val = readArgString(state, 3);
    if (key) {
      ctx.chat.scriptState[key] = val;
    }
    return 0;
  });

  registerFn(L, 'getGlobalVar', (state) => {
    const key = readArgString(state, 2);
    const val = ctx.globalVars?.[key] ?? 'null';
    lua.lua_pushstring(state, to_luastring(val));
    return 1;
  });

  registerFn(L, 'stopChat', () => {
    result.stopSending = true;
    return 0;
  });

  registerFn(L, 'alertNormal', (state) => {
    result.alerts.push(readArgString(state, 2));
    return 0;
  });

  registerFn(L, 'alertError', (state) => {
    result.alerts.push(`Error: ${readArgString(state, 2)}`);
    return 0;
  });

  registerFn(L, 'getChatLength', (state) => {
    lua.lua_pushinteger(state, ctx.chat.messages.length);
    return 1;
  });

  registerFn(L, 'getChat', (state) => {
    const rawIdx = lua.lua_tointeger(state, 2);
    const idx = rawIdx < 0 ? ctx.chat.messages.length + rawIdx : rawIdx;
    const msg = ctx.chat.messages[idx];
    if (!msg) {
      lua.lua_pushnil(state);
    } else {
      pushJsValue(state, { role: msg.role, data: msg.data, time: msg.time ?? 0 });
    }
    return 1;
  });

  registerFn(L, 'getFullChat', (state) => {
    pushJsValue(
      state,
      ctx.chat.messages.map((m) => ({ role: m.role, data: m.data }))
    );
    return 1;
  });

  registerFn(L, 'setChat', (state) => {
    const rawIdx = lua.lua_tointeger(state, 2);
    const val = readArgString(state, 3);
    const idx = rawIdx < 0 ? ctx.chat.messages.length + rawIdx : rawIdx;
    if (ctx.chat.messages[idx]) {
      ctx.chat.messages[idx].data = val;
    }
    return 0;
  });

  registerFn(L, 'addChat', (state) => {
    const roleRaw = readArgString(state, 2);
    const val = readArgString(state, 3);
    const role = roleRaw === 'user' ? 'user' : roleRaw === 'system' ? 'system' : 'char';
    ctx.chat.messages.push({
      id: generateId('msg'),
      role,
      data: val,
      time: Date.now(),
    });
    return 0;
  });

  registerFn(L, 'removeChat', (state) => {
    const rawIdx = lua.lua_tointeger(state, 2);
    const idx = rawIdx < 0 ? ctx.chat.messages.length + rawIdx : rawIdx;
    if (idx >= 0 && idx < ctx.chat.messages.length) {
      ctx.chat.messages.splice(idx, 1);
    }
    return 0;
  });

  registerFn(L, 'getCharacterDesc', (state) => {
    lua.lua_pushstring(state, to_luastring(ctx.character.desc ?? ''));
    return 1;
  });

  registerFn(L, 'setCharacterDesc', (state) => {
    ctx.character.desc = readArgString(state, 2);
    return 0;
  });

  registerFn(L, 'getPersonaDesc', (state) => {
    lua.lua_pushstring(state, to_luastring(ctx.persona.personaPrompt ?? ''));
    return 1;
  });

  registerFn(L, 'getCharacterLastMessage', (state) => {
    for (let i = ctx.chat.messages.length - 1; i >= 0; i--) {
      if (ctx.chat.messages[i].role === 'char') {
        lua.lua_pushstring(state, to_luastring(ctx.chat.messages[i].data));
        return 1;
      }
    }
    lua.lua_pushnil(state);
    return 1;
  });

  registerFn(L, 'getUserLastMessage', (state) => {
    for (let i = ctx.chat.messages.length - 1; i >= 0; i--) {
      if (ctx.chat.messages[i].role === 'user') {
        lua.lua_pushstring(state, to_luastring(ctx.chat.messages[i].data));
        return 1;
      }
    }
    lua.lua_pushnil(state);
    return 1;
  });

  registerFn(L, 'getLoreBooks', (state) => {
    const search = readArgString(state, 2).toLowerCase();
    const all = [
      ...ctx.character.globalLore,
      ...ctx.chat.localLore,
      ...ctx.modules.filter((m) => m.enabled).flatMap((m) => m.lorebook ?? []),
    ];
    const matched = search
      ? all.filter((l) => l.comment.toLowerCase().includes(search) || l.key.toLowerCase().includes(search))
      : all;
    pushJsValue(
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

  registerFn(L, 'cbs', (state) => {
    const raw = readArgString(state, 2);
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
