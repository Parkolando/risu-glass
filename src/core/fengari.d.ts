declare module 'fengari' {
  export const lua: {
    LUA_OK: number;
    LUA_TNIL: number;
    LUA_TBOOLEAN: number;
    LUA_TNUMBER: number;
    LUA_TSTRING: number;
    LUA_TTABLE: number;
    LUA_TFUNCTION: number;
    lua_type(L: unknown, idx: number): number;
    lua_tojsstring(L: unknown, idx: number): string | null;
    lua_toboolean(L: unknown, idx: number): boolean;
    lua_tonumber(L: unknown, idx: number): number;
    lua_tointeger(L: unknown, idx: number): number;
    lua_pushnil(L: unknown): void;
    lua_pushboolean(L: unknown, b: boolean): void;
    lua_pushnumber(L: unknown, n: number): void;
    lua_pushinteger(L: unknown, n: number): void;
    lua_pushstring(L: unknown, s: Uint8Array): void;
    lua_pushjsfunction(L: unknown, fn: (L: unknown) => number): void;
    lua_newtable(L: unknown): void;
    lua_settable(L: unknown, idx: number): void;
    lua_setfield(L: unknown, idx: number, k: Uint8Array): void;
    lua_rawseti(L: unknown, idx: number, n: number): void;
    lua_setglobal(L: unknown, name: Uint8Array): void;
    lua_getglobal(L: unknown, name: Uint8Array): number;
    lua_pcall(L: unknown, nargs: number, nresults: number, msgh: number): number;
    lua_pop(L: unknown, n: number): void;
    lua_gettop(L: unknown): number;
  };
  export const lauxlib: {
    luaL_newstate(): unknown;
    luaL_dostring(L: unknown, s: Uint8Array): number;
    luaL_requiref(L: unknown, modname: Uint8Array, openf: unknown, glb: number): void;
  };
  export const lualib: {
    luaL_openlibs(L: unknown): void;
    luaopen_base: unknown;
    luaopen_coroutine: unknown;
    luaopen_table: unknown;
    luaopen_string: unknown;
    luaopen_utf8: unknown;
    luaopen_math: unknown;
  };
  export function to_luastring(s: string): Uint8Array;
  export function to_jsstring(s: Uint8Array): string;
}
