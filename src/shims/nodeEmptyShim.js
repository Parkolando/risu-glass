// Safe no-op shim for Node built-ins referenced inside fengari's non-browser branches.
// RisuGlass runs Lua in a sandboxed mobile environment with os/io/package disabled.
module.exports = {
  platform: () => 'posix',
  sep: '/',
  delimiter: ':',
  join: (...parts) => parts.filter(Boolean).join('/'),
  resolve: (...parts) => parts.filter(Boolean).join('/'),
  dirname: (p) => String(p || '').split('/').slice(0, -1).join('/') || '.',
  basename: (p) => String(p || '').split('/').pop() || '',
  existsSync: () => false,
  readFileSync: () => {
    throw new Error('fs is disabled in RisuGlass Lua sandbox');
  },
  writeFileSync: () => {
    throw new Error('fs is disabled in RisuGlass Lua sandbox');
  },
  openSync: () => {
    throw new Error('fs is disabled in RisuGlass Lua sandbox');
  },
  closeSync: () => {},
  execSync: () => {
    throw new Error('child_process is disabled in RisuGlass Lua sandbox');
  },
  fileSync: () => {
    throw new Error('tmp is disabled in RisuGlass Lua sandbox');
  },
};
