const { contextBridge, ipcRenderer, webUtils } = require('electron');

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
// Chaque donnée persistante écoute « store:changed » : plus de 10 écouteurs est normal ici.
ipcRenderer.setMaxListeners(200);
const on = (ch) => (cb) => {
  const h = (_e, ...args) => cb(...args);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('clara', {
  isDesktop: true,
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    maximize: () => ipcRenderer.send('win:maximize'),
    close: () => ipcRenderer.send('win:close'),
    onState: on('win:state'),
  },
  store: {
    get: inv('store:get'),
    set: inv('store:set'),
    export: inv('store:export'),
    import: inv('store:import'),
    wipe: inv('store:wipe'),
    onChanged: on('store:changed'),
  },
  log: {
    error: (where, message) => ipcRenderer.send('log:error', where, message),
    open: () => ipcRenderer.send('log:open'),
  },
  sys: { stats: inv('sys:stats'), info: inv('sys:info'), processes: inv('sys:processes'), screenshot: inv('sys:screenshot'), hardware: inv('sys:hardware'), idle: inv('sys:idle'), keepAwake: inv('sys:keepAwake') },
  ai: {
    models: inv('ai:models'),
    chat: (id, body) => ipcRenderer.send('ai:chat', id, body),
    abort: (id) => ipcRenderer.send('ai:abort', id),
    onChunk: (cb) => {
      const h = (_e, data) => cb(data);
      ipcRenderer.on('ai:chunk', h);
      return () => ipcRenderer.removeListener('ai:chunk', h);
    },
  },
  fs: {
    places: inv('fs:places'),
    list: inv('fs:list'),
    read: inv('fs:read'),
    pickFiles: (kind) => ipcRenderer.invoke('fs:pickFiles', kind),
    aiExport: inv('import:aiExport'),
    pickFolder: inv('fs:pickFolder'),
    reveal: inv('fs:reveal'),
    readBinary: inv('fs:readBinary'),
    watchScan: inv('watch:scan'),
    onWatchFile: on('watch:file'),
    onWatchRemoved: on('watch:removed'),
    pathFor: (file) => { try { return webUtils.getPathForFile(file); } catch { return null; } }, // glisser-déposer
  },
  backup: {
    list: inv('backup:list'),
    now: inv('backup:now'),
    restore: inv('backup:restore'),
    verify: inv('backup:verify'),
    health: inv('backup:health'),
    reveal: () => ipcRenderer.send('backup:reveal'),
  },
  dictate: {
    onToggle: on('dictate:toggle'),
    state: (state, text) => ipcRenderer.send('dictate:state', state, text),
    onState: on('dictate:state'),
  },
  weather: { find: inv('weather:find'), now: inv('weather:now') },
  web: { fetch: inv('web:fetch'), search: inv('web:search') },
  tools: { tempSize: inv('tools:tempSize'), tempClean: inv('tools:tempClean'), launch: inv('tools:launch') },
  sec: { status: inv('sec:status') },
  tts: { status: inv('tts:status'), install: inv('tts:install'), speak: inv('tts:speak'), onProgress: on('tts:progress') },
  ha: { energy: inv('ha:energy'), states: inv('ha:states'), call: inv('ha:call') },
  cal: { fetch: inv('cal:fetch'), pick: inv('cal:pick'), openIcs: inv('cal:openIcs'), saveIcs: inv('cal:saveIcs') },
  banner: { get: inv('banner:get'), set: inv('banner:set'), reset: inv('banner:reset') },
  app: {
    shortcutStatus: inv('app:shortcutStatus'),
    onNavigate: on('app:navigate'),
    onHandsFree: on('app:handsfree'),
    onScreenExplain: on('screen:explain'),
    quit: () => ipcRenderer.send('app:quit'),
  },
  quick: {
    ask: (text, opts) => ipcRenderer.send('quick:ask', text, opts),
    onAsk: on('quick:ask'),
    answer: (payload) => ipcRenderer.send('quick:answer', payload),
    onAnswer: on('quick:answer'),
    onFocus: on('quick:focus'),
    onClip: on('quick:clip'),
    hide: () => ipcRenderer.send('quick:hide'),
    openMain: () => ipcRenderer.send('quick:openMain'),
  },
  exportDoc: inv('export:doc'),
  update: { check: inv('update:check'), version: inv('update:version'), download: inv('update:download'), token: inv('update:token'), install: () => ipcRenderer.send('update:install'), onState: on('update:state') },
  companion: { status: inv('companion:status'), setPin: inv('companion:setPin'), pair: inv('companion:pair'), ca: inv('companion:ca') },
  remote: { onAsk: on('remote:ask'), answer: (id, text, extra) => ipcRenderer.send('remote:answer', id, text, extra) },
  modelUpdates: { check: inv('models:checkUpdates'), get: inv('models:updates') },
  strata: { status: inv('strata:status'), setKey: inv('strata:setKey'), open: inv('strata:open') },
  cloud: { status: inv('cloud:status'), setKey: inv('cloud:setKey'), refresh: inv('cloud:refresh'), enable: inv('cloud:enable'), usage: inv('cloud:usage'), setPrice: inv('cloud:setPrice') },
  cb: { status: inv('cb:status'), install: inv('cb:install'), start: inv('cb:start'), speak: inv('cb:speak'), pickRef: inv('cb:pickRef'), stop: inv('cb:stop'), uninstall: inv('cb:uninstall'), presets: inv('cb:presets'), makeRef: inv('cb:makeRef'), onProgress: on('cb:progress') },
  actions: { run: inv('action:run') },
  bubble: {
    move: (dx, dy) => ipcRenderer.send('bubble:move', dx, dy), moved: () => ipcRenderer.send('bubble:moved'),
    click: () => ipcRenderer.send('bubble:click'), menu: () => ipcRenderer.send('bubble:menu'), file: (p) => ipcRenderer.send('bubble:file', p),
    onFile: on('bubble:file'), onDisabled: on('bubble:disabled'),
    state: (s, ms) => ipcRenderer.send('bubble:state', s, ms), onState: on('bubble:state'),
  },
  power: { weak: inv('power:weak'), get: inv('power:get'), onChange: on('power:changed') },
  vault: { status: inv('vault:status'), unlock: inv('vault:unlock'), lock: inv('vault:lock'), enable: inv('vault:enable'), disable: inv('vault:disable'), forget: inv('vault:forget'), recover: inv('vault:recover'), newRecovery: inv('vault:newRecovery') },
  usb: { drives: inv('usb:drives'), status: inv('usb:status'), setSecret: inv('usb:setSecret'), now: inv('usb:now'), restore: inv('usb:restore'), onDone: on('usb:done') },
  sync: { status: inv('sync:status'), now: inv('sync:now'), resolve: inv('sync:resolve'), setSecret: inv('sync:setSecret') },
  mail: { list: inv('mail:list'), read: inv('mail:read'), compose: inv('mail:compose'), setSecret: inv('mail:setSecret') },
  img: { status: inv('img:status'), generate: inv('img:generate'), list: inv('img:list') },
  open: inv('app:open'),
  guide: { open: inv('guide:open') },
  mcp: { list: inv('mcp:list'), save: inv('mcp:save'), remove: inv('mcp:remove'), restart: inv('mcp:restart'), tools: inv('mcp:tools'), call: inv('mcp:call'), onChanged: on('mcp:changed') },
  agentic: { exec: inv('sys:exec'), commandLog: inv('sys:commandLog'), files: inv('files:op') },
  telegram: { status: inv('telegram:status'), setToken: inv('telegram:setToken'), enable: inv('telegram:enable'), notify: inv('telegram:notify'), pair: inv('telegram:pair'), unpair: inv('telegram:unpair'), onChanged: on('telegram:changed') },
  discord: { status: inv('discord:status'), setToken: inv('discord:setToken'), enable: inv('discord:enable'), notify: inv('discord:notify'), pair: inv('discord:pair'), unpair: inv('discord:unpair'), guilds: inv('discord:guilds'), setSalons: inv('discord:setSalons'), post: inv('discord:post'), onChanged: on('discord:changed') },
  captions: { toggle: inv('captions:toggle'), close: () => ipcRenderer.send('captions:close') },
  form: { open: inv('form:open'), save: inv('form:save') },
  share: { save: inv('share:save'), open: inv('share:open') },
  file: { saveAs: inv('file:saveAs') },
  out: { pickDir: inv('out:pickDir'), write: inv('out:write'), reveal: inv('out:reveal') },
  pptx: { save: inv('pptx:save') },
  book: { open: inv('book:open') },
  doc: { markdown: inv('doc:markdown') },
  fsearch: { scan: inv('fsearch:scan'), excerpt: inv('fsearch:excerpt'), open: inv('fsearch:open') },
  photos: { list: inv('photos:list'), thumb: (p, size) => ipcRenderer.invoke('photos:thumb', p, size), analyze: inv('photos:analyze'), trash: inv('photos:trash'), album: inv('photos:album'), lastAlbum: inv('photos:lastAlbum'), undoAlbum: inv('photos:undoAlbum') },
  clips: { list: inv('clips:list'), copy: inv('clips:copy'), pin: inv('clips:pin'), remove: inv('clips:remove'), clear: inv('clips:clear'), onChanged: on('clips:changed') },
  ws: { list: inv('ws:list'), capture: inv('ws:capture'), update: inv('ws:update'), remove: inv('ws:remove'), open: inv('ws:open') },
  pc: { downloadsScan: inv('pc:downloadsScan'), organize: inv('pc:organize'), undoOrganize: inv('pc:undoOrganize'), organizeLog: inv('pc:organizeLog'), trash: inv('pc:trash'), disk: inv('pc:disk'), health: inv('pc:health'), control: inv('pc:control') },
  reload: () => ipcRenderer.send('app:reload'),
  notify: (title, body, page, inApp) => ipcRenderer.send('app:notify', title, body, page, inApp),
});
