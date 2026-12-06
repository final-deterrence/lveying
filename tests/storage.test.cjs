const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const ts = require('typescript');
const bcrypt = require('bcryptjs');

// 在临时目录编译实际存储与接口代码；测试始终使用独立数据库，不接触项目 data/。
const root = path.resolve(__dirname, '..');
const season28Programs = require(path.join(root, 'lib/season28-programs.json'));
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'lveying-sqlite-test-'));
const compiled = path.join(temp, 'compiled');
fs.mkdirSync(compiled);
fs.symlinkSync(path.join(root, 'node_modules'), path.join(compiled, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
const ticketModule = 'public/wujiandao/tickets.mjs';
fs.mkdirSync(path.dirname(path.join(compiled, ticketModule)), { recursive: true });
fs.copyFileSync(path.join(root, ticketModule), path.join(compiled, ticketModule));
const files = [
  'lib/defaultData.ts', 'lib/ip.ts', 'lib/database.ts', 'lib/dataStore.ts', 'lib/userManager.ts', 'lib/auth.ts', 'lib/adminPassword.ts',
  'lib/danmakuPolicy.ts', 'lib/danmakuLength.ts', 'lib/danmakuGuard.ts', 'lib/danmakuAi.ts', 'lib/lotteryStage.ts', 'app/api/admin/banned-ips/route.ts',
  'app/api/admin/danmaku-settings/route.ts',
  'app/api/lottery/draw/route.ts', 'app/api/lottery/history/route.ts', 'app/api/lottery/result/route.ts',
  'app/api/danmaku/route.ts', 'app/api/danmaku/public/route.ts', 'app/api/danmaku/censored/route.ts',
  'app/api/danmaku/export/route.ts',
  'lib/homepageLinks.ts', 'app/api/admin/homepage/route.ts',
  'app/api/programs/route.ts', 'app/api/programs/add/route.ts', 'app/api/admin/programs/publication/route.ts',
  'app/api/admin/login/route.ts', 'app/api/admin/change-password/route.ts',
];
for (const file of files) {
  const source = fs.readFileSync(path.join(root, file), 'utf8')
    .replace(/(['"])@\/([^'"]+)\1/g, (_, quote, name) => JSON.stringify(path.join(compiled, name)));
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const destination = path.join(compiled, file.replace(/\.ts$/, '.js'));
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, output);
}
const { getDatabase, transaction } = require(path.join(compiled, 'lib/database.js'));
const { DataStore } = require(path.join(compiled, 'lib/dataStore.js'));
const { UserManager } = require(path.join(compiled, 'lib/userManager.js'));
const { defaultData } = require(path.join(compiled, 'lib/defaultData.js'));
const { submitDanmaku, saveDanmakuAiReview, getDanmakuClientIp, getDanmakuClientId, DANMAKU_CLIENT_COOKIE } = require(path.join(compiled, 'lib/danmakuGuard.js'));
const { getDanmakuSettings, saveDanmakuSettings, reviewDanmaku, getDanmakuGuardStats, validateDanmakuSettings, setDanmakuSubmissionOpen } = require(path.join(compiled, 'lib/danmakuPolicy.js'));
const { canonicalIp } = require(path.join(compiled, 'lib/ip.js'));
const { buildStageView, createRevealOrder, restoreRevealOrder, initialStage, formatNumber } = require(path.join(compiled, 'lib/lotteryStage.js'));
const testJwtSecret = randomBytes(32).toString('hex');
const originalJwtSecret = process.env.JWT_SECRET;
const originalAdminPassword = process.env.ADMIN_INITIAL_PASSWORD;
process.env.JWT_SECRET = testJwtSecret;
delete process.env.ADMIN_INITIAL_PASSWORD;

function fixture(legacy) {
  const directory = fs.mkdtempSync(path.join(temp, 'data-'));
  if (legacy) fs.writeFileSync(path.join(directory, 'store.json'), JSON.stringify(legacy));
  process.env.LVEYING_DATA_DIR = directory;
  return directory;
}

function configureAi(t, vars) {
  const previous = Object.entries(vars).map(([key]) => [key, process.env[key]]);
  Object.assign(process.env, vars);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

after(() => {
  for (const db of globalThis.lveyingDatabases.values()) db.close();
  delete process.env.LVEYING_DATA_DIR;
  if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalJwtSecret;
  if (originalAdminPassword === undefined) delete process.env.ADMIN_INITIAL_PASSWORD;
  else process.env.ADMIN_INITIAL_PASSWORD = originalAdminPassword;
  fs.rmSync(temp, { recursive: true, force: true });
});

test('管理员登录须配置密钥，新数据库可在配置初始密码后创建管理员', async t => {
  const directory = fixture();
  const { POST: login } = require(path.join(compiled, 'app/api/admin/login/route.js'));
  const { POST: changePassword } = require(path.join(compiled, 'app/api/admin/change-password/route.js'));
  const { verifyToken } = require(path.join(compiled, 'lib/auth.js'));
  const request = (route, params, headers) => new Request(`http://localhost/api/admin/${route}`, {
    method: 'POST', body: JSON.stringify(params), headers,
  });
  const signIn = password => login(request('login', { password }));
  const reloadDatabase = () => {
    const file = path.join(directory, 'lveying.sqlite');
    globalThis.lveyingDatabases.get(file).close();
    globalThis.lveyingDatabases.delete(file);
  };
  t.after(() => {
    process.env.JWT_SECRET = testJwtSecret;
    delete process.env.ADMIN_INITIAL_PASSWORD;
  });

  const users = new UserManager();
  assert.equal(users.getUser('admin'), null);
  assert.equal((await signIn('admin123')).status, 401);
  process.env.ADMIN_INITIAL_PASSWORD = randomBytes(16).toString('hex');
  const initialPassword = process.env.ADMIN_INITIAL_PASSWORD;
  reloadDatabase();
  assert.equal((await signIn('admin123')).status, 401);
  const loginResponse = await signIn(initialPassword);
  assert.equal(loginResponse.status, 200);
  const { token } = await loginResponse.json();
  assert.equal(verifyToken(token).role, 'admin');
  delete process.env.JWT_SECRET;
  assert.equal(verifyToken(token), null);
  assert.equal((await signIn(initialPassword)).status, 503);
  process.env.JWT_SECRET = 'too-short';
  assert.equal((await signIn(initialPassword)).status, 503);
  process.env.JWT_SECRET = testJwtSecret;

  process.env.ADMIN_INITIAL_PASSWORD = randomBytes(16).toString('hex');
  reloadDatabase();
  assert.equal((await signIn(process.env.ADMIN_INITIAL_PASSWORD)).status, 401);
  delete process.env.ADMIN_INITIAL_PASSWORD;
  reloadDatabase();
  assert.equal((await signIn(initialPassword)).status, 200);

  const change = (currentPassword, newPassword) => changePassword(request(
    'change-password', { currentPassword, newPassword }, { Authorization: `Bearer ${token}` },
  ));
  assert.equal((await change('wrong-password', 'admin123')).status, 400);
  assert.equal((await change(initialPassword, 'admin123')).status, 200);
  reloadDatabase();
  assert.equal((await signIn('admin123')).status, 200);
  assert.equal((await signIn(initialPassword)).status, 401);
  assert.equal((await change('admin123', initialPassword)).status, 200);
  assert.equal((await signIn('admin123')).status, 401);
});

test('升级时禁用旧默认密码，配置初始密码后替换旧版自动生成的账号凭据', async t => {
  const directory = fixture();
  const timestamp = '2025-01-01';
  const oldDefaultHash = '$2a$10$wk0XSi7rOwEqDM1fQCNnxu96nXtwlKAsIa9SzWQtmH9ccZaIg4a5m';
  getDatabase().prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?)')
    .run('admin', oldDefaultHash, 'admin', timestamp, timestamp);
  const users = new UserManager();
  assert.equal(await users.verifyPassword('admin', 'admin123'), false);
  process.env.ADMIN_INITIAL_PASSWORD = randomBytes(16).toString('hex');
  t.after(() => { delete process.env.ADMIN_INITIAL_PASSWORD; });
  getDatabase().close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  assert.equal(await users.verifyPassword('admin', process.env.ADMIN_INITIAL_PASSWORD), true);
  assert.equal(await users.verifyPassword('admin', 'admin123'), false);
  assert.equal(users.getUser('admin').createdAt, timestamp);
  assert.equal(new DataStore().getPrograms().length, 5);
});

test('显式配置的旧版密码只允许在开发环境初始化和登录', async t => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.ADMIN_INITIAL_PASSWORD = 'admin123';
  t.after(() => {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
    delete process.env.ADMIN_INITIAL_PASSWORD;
  });
  const users = new UserManager();

  fixture();
  process.env.NODE_ENV = 'development';
  assert.equal(await users.verifyPassword('admin', 'admin123'), true);

  process.env.NODE_ENV = 'production';
  assert.equal(await users.verifyPassword('admin', 'admin123'), false);
  fixture();
  assert.equal(users.getUser('admin'), null);
});

test('导入旧 JSON，保留节目、弹幕、抽奖、封禁、管理员密码；重启不重复导入', async () => {
  const legacy = structuredClone(defaultData);
  legacy.danmakus = [{ id: 'old', content: '旧弹幕', timestamp: 100, censor: true, censoredAt: 200, ip: '::ffff:1.2.3.4' }];
  legacy.bannedIps = ['::ffff:9.8.7.6'];
  delete legacy.lotteryResults;
  legacy.lotteryResult = { id: 'result', title: '特等奖', numbers: [18], timestamp: 300 };
  const directory = fixture(legacy);
  const passwordHash = await bcrypt.hash('existing-password', 4);
  const users = { admin: { username: 'admin', passwordHash, role: 'admin', createdAt: 'old-date', updatedAt: 'old-date' } };
  fs.writeFileSync(path.join(directory, 'users.json'), JSON.stringify(users));
  const store = new DataStore();
  assert.equal(store.getPrograms().length, 5);
  assert.equal(store.getDanmakus().danmakus[0].id, 'old');
  assert.equal(store.getDanmakus().danmakus[0].ip, '1.2.3.4');
  assert.deepEqual(store.getLatestLotteryResult().numbers, [18]);
  assert.equal(store.isIpBanned('9.8.7.6'), true);
  const manager = new UserManager();
  assert.equal(await manager.verifyPassword('admin', 'existing-password'), true);
  assert.equal(await manager.verifyPassword('admin', 'admin123'), false);
  assert.equal(await manager.updatePassword('admin', 'new-password'), true);
  assert.equal(await manager.verifyPassword('admin', 'existing-password'), false);
  assert.equal(await manager.verifyPassword('admin', 'new-password'), true);
  assert.equal(await manager.createUser('helper', 'helper-password'), true);
  assert.equal(manager.getAllUsers().some(user => 'passwordHash' in user), false);
  assert.equal(manager.deleteUser('helper'), true);
  const db = getDatabase();
  db.close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  assert.equal(new DataStore().getDanmakus().stats.total, 1);
  assert.equal(await manager.verifyPassword('admin', 'new-password'), true);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'store.json'), 'utf8')), legacy);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(directory, 'users.json'), 'utf8')), users);
  assert.equal(getDatabase().prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
});

test('损坏的旧数据中止迁移并回滚，修复后可重试', () => {
  const directory = fixture({ ...defaultData, danmakus: [{ id: 'broken', timestamp: 1, censor: false }] });
  const source = fs.readFileSync(path.join(directory, 'store.json'), 'utf8');
  assert.throws(() => getDatabase());
  assert.equal(fs.readFileSync(path.join(directory, 'store.json'), 'utf8'), source);
  const check = new DatabaseSync(path.join(directory, 'lveying.sqlite'));
  assert.equal(check.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'programs'").get().n, 0);
  check.close();
  fs.writeFileSync(path.join(directory, 'store.json'), JSON.stringify(defaultData));
  assert.equal(new DataStore().getPrograms().length, 5);
});

test('分页有稳定排序；晚审核、撤回、封禁、删除立即反映到公开快照且不泄漏 IP', () => {
  const legacy = structuredClone(defaultData);
  legacy.danmakus = Array.from({ length: 125 }, (_, i) => ({ id: `message-${i}`, content: `内容${i}`, timestamp: i, censor: i >= 100, censoredAt: i >= 100 ? i : undefined, ip: i % 2 ? '1.2.3.4' : '5.6.7.8' }));
  const directory = fixture(legacy);
  const store = new DataStore();
  assert.deepEqual(store.getDanmakus().stats, { total: 125, approved: 25, pending: 100, rejected: 0 });
  assert.equal(store.getDanmakus(1).danmakus.length, 50);
  assert.equal(store.getDanmakus(3).danmakus.length, 25);
  assert.equal(store.getDanmakus(1, 50, true).pagination.totalPages, 2);
  assert.equal(store.getDanmakus(999).pagination.page, 3);
  assert.equal(store.getPublicDanmakus().length, 20);
  assert.equal(store.getPublicDanmakus().some(item => 'ip' in item), false);
  assert.equal(store.updateDanmakuCensor('message-0', true), true);
  assert.equal(store.getPublicDanmakus()[0].id, 'message-0');
  const secondDb = new DatabaseSync(path.join(directory, 'lveying.sqlite'));
  const second = new DataStore(secondDb);
  second.updateDanmakuCensor('message-0', false);
  assert.equal(store.getPublicDanmakus().some(item => item.id === 'message-0'), false);
  const ban = store.banIp('::ffff:1.2.3.4');
  assert.equal(ban.success, true);
  assert.equal(ban.affected, 12);
  assert.equal(store.getPublicDanmakus().some(item => Number(item.id.split('-')[1]) % 2), false);
  assert.equal(store.deleteDanmaku('message-124'), true);
  assert.equal(store.getPublicDanmakus().some(item => item.id === 'message-124'), false);
  store.clearDanmakus();
  assert.deepEqual(store.getPublicDanmakus(), []);
  secondDb.close();
});

test('节目和抽奖局部写入不覆盖弹幕；事务失败不清空原节目', () => {
  fixture();
  const store = new DataStore();
  const message = store.addDanmaku('演出精彩', '127.0.0.1');
  const parent = store.addProgram('新节目', 0, [['演员', ['小明']]], '组合');
  const child = store.addProgram('子节目', 0, null, null, parent.id, 1);
  assert.equal(store.getHierarchicalPrograms()[1].id, child.id);
  store.updateProgramDetails(parent.id, '改名', 0, null, '组合');
  store.updateProgramStatus(parent.id, true);
  assert.equal(store.getPrograms()[0].completed, true);
  const result = store.addLotteryResult('一等奖', [1, 2, 3]);
  store.updateLotteryConfig({ count: 3 });
  assert.equal(store.getLotteryConfig().count, 3);
  assert.equal(store.getDanmakus().danmakus[0].id, message.id);
  const before = store.getPrograms();
  assert.throws(() => store.updatePrograms([before[0], before[0]]));
  assert.deepEqual(store.getPrograms(), before);
  store.deleteProgram(parent.id);
  assert.equal(store.getPrograms().some(item => item.id === child.id), false);
  assert.equal(store.deleteLotteryResult(result.id), true);
});

test('节目单默认隐藏，管理员保存草稿后可发布和撤回，发布状态跨重启保留', async () => {
  const directory = fixture(structuredClone(defaultData));
  const { GET } = require(path.join(compiled, 'app/api/programs/route.js'));
  const { POST } = require(path.join(compiled, 'app/api/programs/add/route.js'));
  const { PUT } = require(path.join(compiled, 'app/api/admin/programs/publication/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  const programsUrl = 'http://localhost/api/programs';
  const headersFor = role => ({ Authorization: `Bearer ${generateToken({ username: role, role })}`, 'Content-Type': 'application/json' });
  const adminHeaders = headersFor('admin');
  const read = headers => GET(new Request(programsUrl, { headers }));
  const write = (url, method, body, headers) => new Request(url, { method, headers, body: JSON.stringify(body) });
  const publish = (body, headers = adminHeaders) => PUT(write('http://localhost/api/admin/programs/publication', 'PUT', body, headers));

  const store = new DataStore();
  const draft = await (await read(adminHeaders)).json();
  assert.equal(draft.published, false);
  assert.equal(draft.programs.length, 5);

  const added = await POST(write(`${programsUrl}/add`, 'POST', { title: '未公布的节目', order: 0 }, adminHeaders));
  assert.equal(added.status, 200);
  const { program } = await added.json();
  assert.equal((await (await read(adminHeaders)).json()).programs[0].id, program.id);
  const publicResponse = await read();
  assert.equal(publicResponse.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await publicResponse.json(), { programs: [] });
  assert.deepEqual(await (await read(headersFor('audience'))).json(), { programs: [] });
  assert.deepEqual(store.getHierarchicalPrograms(true), []);
  assert.equal((await publish({ published: true }, {})).status, 401);
  assert.equal((await publish({ published: true }, headersFor('audience'))).status, 401);
  assert.equal((await publish({ published: 'true' })).status, 400);

  assert.deepEqual(await (await publish({ published: true })).json(), { published: true });
  assert.equal((await (await read()).json()).programs[0].id, program.id);
  store.updateProgramStatus(program.id, true);
  getDatabase().close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  assert.equal((await (await read(adminHeaders)).json()).published, true);
  assert.equal((await (await read()).json()).programs[0].completed, true);

  assert.deepEqual(await (await publish({ published: false })).json(), { published: false });
  assert.deepEqual(await (await read()).json(), { programs: [] });
  assert.equal((await (await read(adminHeaders)).json()).programs.length, 6);
  store.updatePrograms([]);
  assert.equal((await publish({ published: true })).status, 400);
  assert.equal(store.isProgramSchedulePublished(), false);
});

test('批量载入第二十八届节目单后保持未发布并保留其他数据库数据', async () => {
  const legacy = structuredClone(defaultData);
  legacy.lotteryResults = [{ id: 'existing-lottery', title: '保留奖项', numbers: [28], timestamp: 100 }];
  fixture(legacy);
  const store = new DataStore();
  const { POST } = require(path.join(compiled, 'app/api/programs/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  assert.equal(store.isProgramSchedulePublished(), false);
  assert.equal(store.getPrograms().length, 5);
  const response = await POST(new Request('http://localhost/api/programs', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + generateToken({ username: 'admin', role: 'admin' }), 'Content-Type': 'application/json' },
    body: JSON.stringify({ programs: season28Programs }),
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).programs.length, 21);
  const programs = store.getHierarchicalPrograms();
  assert.equal(programs.length, 21);
  assert.equal(programs[0].title, '半衰七乐队《HALF-L7FE》');
  assert.equal(programs.at(-1).title, '音乐剧《奥德赛：风与海》');
  assert.equal(programs[1].performers[0][1].length, 13);
  assert.equal(programs.every(program => !program.completed), true);
  assert.equal(store.isProgramSchedulePublished(), false);
  assert.deepEqual(store.getAllLotteryResults().map(result => result.id), ['existing-lottery']);
});

test('十万条历史记录时公开查询命中索引且只返回 20 条；导出分批且有结束边界', t => {
  fixture();
  const db = getDatabase();
  const insert = db.prepare('INSERT INTO danmakus (id, content, timestamp, censor, censored_at) VALUES (?, ?, ?, ?, ?)');
  transaction(db, () => {
    for (let i = 0; i < 100000; i++) insert.run(`bulk-${i}`, `历史弹幕 ${i}`, i, i % 2, i % 2 ? i : null);
  });
  const plan = db.prepare('EXPLAIN QUERY PLAN SELECT id, content FROM danmakus WHERE censor = 1 ORDER BY COALESCE(censored_at, timestamp) DESC, seq DESC LIMIT 20').all();
  assert.match(JSON.stringify(plan), /danmakus_public/);
  assert.doesNotMatch(JSON.stringify(plan), /TEMP B-TREE/);
  const store = new DataStore();
  const start = performance.now();
  for (let i = 0; i < 1000; i++) assert.equal(store.getPublicDanmakus().length, 20);
  t.diagnostic(`十万条历史下 1000 次缓存读取耗时 ${(performance.now() - start).toFixed(1)}ms（本机测试，不代表服务器容量）`);
  const batch = store.exportDanmakus();
  assert.equal(batch.danmakus.length, 1000);
  assert.equal(batch.hasMore, true);
  store.addDanmaku('导出期间的新消息');
  const last = store.exportDanmakus(99000, batch.snapshot);
  assert.equal(last.danmakus.length, 1000);
  assert.equal(last.hasMore, false);
  assert.equal(last.danmakus.some(item => item.content === '导出期间的新消息'), false);
});

test('多个进程并发写入，消息不丢失且 ID 不重复', async () => {
  const directory = fixture();
  getDatabase();
  const code = `const {DataStore}=require(${JSON.stringify(path.join(compiled, 'lib/dataStore.js'))});const store=new DataStore();for(let i=0;i<100;i++)store.addDanmaku('并发消息');`;
  await Promise.all(Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', code], { env: { ...process.env, LVEYING_DATA_DIR: directory }, stdio: ['ignore', 'ignore', 'pipe'] });
    let error = '';
    child.stderr.on('data', chunk => { error += chunk; });
    child.on('error', reject);
    child.on('exit', status => status === 0 ? resolve() : reject(new Error(error)));
  })));
  const db = getDatabase();
  const counts = db.prepare('SELECT COUNT(*) AS total, COUNT(DISTINCT id) AS uniqueIds FROM danmakus').get();
  assert.equal(counts.total, 400);
  assert.equal(counts.uniqueIds, 400);
});

test('API 分页校验、鉴权、公开脱敏及增删审核流程', async () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const api = require(path.join(compiled, 'app/api/danmaku/route.js'));
  const publicApi = require(path.join(compiled, 'app/api/danmaku/public/route.js'));
  const screenApi = require(path.join(compiled, 'app/api/danmaku/censored/route.js'));
  const exportApi = require(path.join(compiled, 'app/api/danmaku/export/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  const headers = { Authorization: `Bearer ${generateToken({ role: 'admin', username: 'admin' })}`, 'Content-Type': 'application/json' };
  const url = 'http://localhost/api/danmaku';
  assert.equal((await api.GET(new Request(url))).status, 401);
  assert.equal((await exportApi.GET(new Request(url))).status, 401);
  assert.equal((await api.GET(new Request(url + '?pageSize=10000', { headers }))).status, 400);
  assert.equal((await api.GET(new Request(url + '?status=invalid', { headers }))).status, 400);
  const posted = await api.POST(new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': '1.2.3.4' }, body: JSON.stringify({ content: '新弹幕' }) }));
  assert.deepEqual(await posted.json(), { success: true });
  const message = new DataStore().getDanmakus().danmakus[0];
  assert.equal(message.censor, false);
  assert.deepEqual((await (await publicApi.GET()).json()).danmakus, []);
  await api.PATCH(new Request(url, { method: 'PATCH', headers, body: JSON.stringify({ id: message.id, censor: true }) }));
  const publicItems = (await (await screenApi.GET()).json()).danmakus;
  assert.equal(publicItems[0].id, message.id);
  assert.equal('ip' in publicItems[0], false);
  assert.equal((await (await api.GET(new Request(url, { headers }))).json()).pagination.total, 1);
  assert.equal((await (await exportApi.GET(new Request(url, { headers }))).json()).danmakus.length, 1);
  assert.equal((await api.PATCH(new Request(url, { method: 'PATCH', headers, body: JSON.stringify({ id: message.id, reviewStatus: 'invalid' }) }))).status, 400);
  assert.equal((await api.PATCH(new Request(url, { method: 'PATCH', headers, body: JSON.stringify({ id: message.id, reviewStatus: 'rejected' }) }))).status, 200);
  assert.deepEqual((await (await screenApi.GET()).json()).danmakus, []);
  const rejected = await (await api.GET(new Request(url + '?status=rejected', { headers }))).json();
  assert.equal(rejected.danmakus[0].review.source, 'manual');
  assert.equal(rejected.stats.pending, 0);
  await api.DELETE(new Request(url, { method: 'DELETE', headers, body: '{}' }));
  assert.deepEqual((await (await screenApi.GET()).json()).danmakus, []);
});

test('弹幕发送默认关闭，仅管理员可开放和暂停，设置跨重启保留', async () => {
  const directory = fixture(structuredClone(defaultData));
  const api = require(path.join(compiled, 'app/api/danmaku/route.js'));
  const publicApi = require(path.join(compiled, 'app/api/danmaku/public/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  const url = 'http://localhost/api/danmaku';
  const admin = { Authorization: `Bearer ${generateToken({ role: 'admin' })}` };
  const guest = { Authorization: `Bearer ${generateToken({ role: 'guest' })}` };
  const change = (submissionOpen, headers) => api.PUT(new Request(url, {
    method: 'PUT', headers, body: JSON.stringify({ submissionOpen }),
  }));
  const send = (headers = {}) => api.POST(new Request(url, {
    method: 'POST', headers: { 'X-Real-IP': '1.2.3.4', ...headers },
    body: JSON.stringify({ content: '加油' }),
  }));

  assert.equal((await (await publicApi.GET()).json()).submissionOpen, false);
  assert.equal((await change(true)).status, 401);
  assert.equal((await change(true, guest)).status, 401);
  assert.equal((await change('true', admin)).status, 400);
  for (const headers of [{}, admin]) {
    const response = await send(headers);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).submissionOpen, false);
  }
  assert.deepEqual(submitDanmaku('加油', '1.2.3.4', 'closed-client'), { ok: false, reason: 'closed' });
  const store = new DataStore();
  assert.equal(store.getDanmakus().stats.total, 0);
  assert.equal(getDatabase().prepare('SELECT COUNT(*) AS total FROM danmaku_rate_events').get().total, 0);

  assert.deepEqual(await (await change(true, admin)).json(), { submissionOpen: true });
  getDatabase().close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  assert.equal((await (await publicApi.GET()).json()).submissionOpen, true);
  assert.deepEqual(await (await send()).json(), { success: true });
  assert.equal(store.getPublicDanmakus().length, 1);

  assert.deepEqual(await (await change(false, admin)).json(), { submissionOpen: false });
  assert.equal((await send()).status, 403);
  const publicResponse = await (await publicApi.GET()).json();
  assert.equal(publicResponse.submissionOpen, false);
  assert.equal(publicResponse.danmakus.length, 1);
  assert.equal(store.getDanmakus().stats.total, 1);
});

test('在线备份包含 WAL 内最新写入，可恢复数据库', () => {
  const directory = fixture();
  const store = new DataStore();
  const message = store.addDanmaku('备份时尚在 WAL 中的记录');
  const destination = path.join(temp, 'backup.sqlite');
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/backup-db.cjs'), destination], { env: { ...process.env, LVEYING_DATA_DIR: directory }, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  const backup = new DatabaseSync(destination, { readOnly: true });
  assert.equal(backup.prepare('SELECT id FROM danmakus').get().id, message.id);
  assert.equal(backup.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  backup.close();
});

test('自动审核只完整匹配允许短句，禁用词优先，未知内容和关闭规则时待审', () => {
  fixture();
  const settings = getDanmakuSettings();
  for (const content of ['加油', '加油！！！', '好听！', '学生节快乐~']) {
    assert.equal(reviewDanmaku(content, settings.moderation).status, 'approved', content);
  }
  for (const content of ['加油但是还有其他话', '别加油', '加油\u200b', '加油<script>', '联系我 https://example.com', '演员名字加油', '加油加油']) {
    assert.equal(reviewDanmaku(content, settings.moderation).status, 'pending', content);
  }
  const conflict = { enabled: true, allowPhrases: ['禁用广告', 'safe'], blockTerms: ['禁用', 'SPAM'] };
  for (const content of ['禁用广告', '欢迎 s.p.a.m', 'ＳＰＡＭ', 's\u200bp a m']) {
    assert.equal(reviewDanmaku(content, conflict).status, 'rejected', content);
  }
  assert.equal(reviewDanmaku('加油', { ...settings.moderation, enabled: false }).status, 'pending');
});

test('自动通过、拦截和待审独立统计；原因仅后台返回；人工可以覆盖与撤回', () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const store = new DataStore();
  const settings = getDanmakuSettings();
  const now = Date.now();
  const approved = submitDanmaku('加油！', '1.2.3.4', 'browser-a', settings, now).danmaku;
  const pending = submitDanmaku('新节目真精彩', '1.2.3.4', 'browser-b', settings, now).danmaku;
  const rejected = submitDanmaku('傻逼', '1.2.3.4', 'browser-c', settings, now).danmaku;
  assert.deepEqual(store.getDanmakus().stats, { total: 3, approved: 1, pending: 1, rejected: 1 });
  assert.equal(store.getDanmakus(1, 50, 'pending').danmakus[0].id, pending.id);
  assert.equal(store.getDanmakus(1, 50, 'rejected').danmakus[0].review.source, 'auto');
  assert.match(store.getDanmakus(1, 50, 'rejected').danmakus[0].review.reason, /命中/);
  assert.deepEqual(store.getPublicDanmakus().map(d => d.id), [approved.id]);
  assert.equal(store.getPublicDanmakus().some(d => 'review' in d || 'ip' in d), false);
  assert.equal(store.exportDanmakus(0, undefined, 'rejected').danmakus[0].id, rejected.id);
  store.updateDanmakuReview(rejected.id, 'approved');
  assert.equal(store.getPublicDanmakus().some(d => d.id === rejected.id), true);
  assert.equal(store.getDanmakus(1, 50, 'approved').danmakus.find(d => d.id === rejected.id).review.source, 'manual');
  store.updateDanmakuReview(approved.id, 'rejected');
  assert.equal(store.getPublicDanmakus().some(d => d.id === approved.id), false);
  store.updateDanmakuReview(rejected.id, 'pending');
  assert.equal(store.getPublicDanmakus().some(d => d.id === rejected.id), false);
  assert.equal(store.getDanmakus(1, 50, true).stats.pending, 2);
  store.deleteDanmaku(approved.id);
  assert.equal(getDatabase().prepare('SELECT COUNT(*) AS n FROM danmaku_reviews WHERE danmaku_id = ?').get(approved.id).n, 0);
});

test('完全相同的弹幕复用最近人工结论；拦截规则和待审重置优先', () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const store = new DataStore();
  const original = submitDanmaku('这句话由管理员决定', '1.2.3.4', 'first-browser').danmaku;
  assert.equal(original.review.status, 'pending');
  store.updateDanmakuReview(original.id, 'approved');

  const approvedCopy = submitDanmaku('这句话由管理员决定', '1.2.3.4', 'second-browser').danmaku;
  assert.equal(approvedCopy.review.status, 'approved');
  assert.match(approvedCopy.review.reason, /历史人工审核结论/);
  assert.equal(approvedCopy.review.source, 'auto');
  assert.equal(submitDanmaku('这句话由管理员决定！', '1.2.3.4', 'third-browser').danmaku.review.status, 'pending');

  const rejectedOriginal = submitDanmaku('另一句需要拦截', '1.2.3.4', 'fourth-browser').danmaku;
  store.updateDanmakuReview(rejectedOriginal.id, 'rejected');
  const rejectedCopy = submitDanmaku('另一句需要拦截', '1.2.3.4', 'fifth-browser').danmaku;
  assert.equal(rejectedCopy.review.status, 'rejected');
  assert.match(rejectedCopy.review.reason, /历史人工审核结论/);

  store.updateDanmakuReview(original.id, 'pending');
  const resetCopy = submitDanmaku('这句话由管理员决定', '1.2.3.4', 'sixth-browser').danmaku;
  assert.equal(resetCopy.review.status, 'pending');

  const settings = getDanmakuSettings();
  settings.moderation.blockTerms.push('这句话由管理员决定');
  const blockedCopy = submitDanmaku('这句话由管理员决定', '1.2.3.4', 'seventh-browser', settings).danmaku;
  assert.equal(blockedCopy.review.status, 'rejected');
  assert.match(blockedCopy.review.reason, /拦截词/);
});

test('同一浏览器间隔 5 秒、滚动一分钟最多 10 条；清空弹幕不重置限流', () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const settings = getDanmakuSettings();
  const now = Date.now();
  assert.equal(submitDanmaku('第一条', '1.2.3.4', 'client', settings, now).ok, true);
  const early = submitDanmaku('过快', '1.2.3.4', 'client', settings, now + 4999);
  assert.equal(early.ok, false);
  assert.equal(early.reason, 'rate_limit');
  assert.equal(early.retryAfter, 1);
  for (let i = 1; i < 10; i++) assert.equal(submitDanmaku(`第${i}条`, '1.2.3.4', 'client', settings, now + 5000 * i).ok, true);
  assert.equal(submitDanmaku('第十一条', '1.2.3.4', 'client', settings, now + 50000).ok, false);
  new DataStore().clearDanmakus();
  assert.equal(submitDanmaku('清空后尝试', '1.2.3.4', 'client', settings, now + 59999).ok, false);
  assert.equal(submitDanmaku('窗口过期', '1.2.3.4', 'client', settings, now + 60000).ok, true);
  assert.equal(getDatabase().prepare('SELECT COUNT(*) AS n FROM danmakus').get().n, 1);
});

test('多人共用 IP 可分别发送，换浏览器不能绕过 IP 限制；IPv6 /64 及映射写法归一', () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const settings = getDanmakuSettings();
  settings.rateLimit.ipPerMinute = 2;
  const now = Date.now();
  assert.equal(submitDanmaku('加油', '::ffff:1.2.3.4', 'a', settings, now).ok, true);
  assert.equal(submitDanmaku('加油', '1.2.3.4', 'b', settings, now).ok, true);
  assert.equal(submitDanmaku('加油', '::ffff:102:304', 'c', settings, now).reason, 'rate_limit');
  assert.equal(submitDanmaku('加油', '2001:DB8:ABCD:0001::1', 'v6a', settings, now).ok, true);
  assert.equal(submitDanmaku('加油', '2001:db8:abcd:1::2', 'v6b', settings, now).ok, true);
  assert.equal(submitDanmaku('加油', '2001:db8:abcd:1:ffff::3', 'v6c', settings, now).ok, false);
  assert.equal(submitDanmaku('加油', '2001:db8:abcd:2::1', 'v6d', settings, now).ok, true);
  assert.equal(canonicalIp('[2001:DB8:0:0:0:0:0:1]'), '2001:db8::1');
  for (const invalid of ['1.2.3.4, 5.6.7.8', 'unknown', '1.2.3.4:1234', '[1.2.3.4', '::1%eth0']) assert.equal(canonicalIp(invalid), null);
});

test('同一浏览器重复内容分别进入审核，已通过内容在大屏一分钟内去重，限流记录跨重启保留', () => {
  const directory = fixture();
  setDanmakuSubmissionOpen(true);
  const settings = getDanmakuSettings();
  settings.moderation.allowPhrases = ['hello world'];
  const now = Date.now();
  const store = new DataStore();
  assert.equal(submitDanmaku('HELLO world', '1.2.3.4', 'a', settings, now).danmaku.review.status, 'approved');
  const duplicate = submitDanmaku('ｈｅｌｌｏ world', '1.2.3.4', 'a', settings, now + 5000);
  assert.equal(duplicate.ok, true);
  assert.equal(duplicate.danmaku.review.status, 'pending');
  assert.match(duplicate.danmaku.review.reason, /重复内容/);
  assert.equal(submitDanmaku('HELLO world', '1.2.3.4', 'b', settings, now + 5000).danmaku.review.status, 'approved');
  assert.equal(store.getDanmakus(1, 50, 'all').danmakus.filter(item => item.content.normalize('NFKC').toLowerCase().includes('hello')).length, 3);
  assert.equal(store.getDanmakus(1, 50, 'pending').danmakus[0].id, duplicate.danmaku.id);
  const recentHello = store.getPublicDanmakus().filter(item => item.content.toLowerCase().includes('hello'));
  assert.equal(recentHello.length, 1);
  assert.equal(recentHello[0].repeatCount, 2);
  getDatabase().close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  const afterRestart = submitDanmaku('hello world', '1.2.3.4', 'a', settings, now + 10000);
  assert.equal(afterRestart.ok, true);
  assert.equal(afterRestart.danmaku.review.status, 'pending');
  assert.equal(new DataStore().getDanmakus(1, 50, 'pending').danmakus.length, 2);
  assert.equal(submitDanmaku('hello world', '1.2.3.4', 'a', settings, now + 70000).danmaku.review.status, 'approved');
  const separatedHello = new DataStore().getPublicDanmakus().filter(item => item.content.toLowerCase().includes('hello'));
  assert.equal(separatedHello.length, 2);
  assert.deepEqual(separatedHello.map(item => item.repeatCount), [1, 2]);
});

test('相同弹幕在不足一分钟时合并，间隔达到一分钟后重新显示', () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const settings = getDanmakuSettings();
  settings.moderation.allowPhrases = ['同一句话'];
  const now = Date.now();

  for (const [clientId, timestamp] of [['first', now], ['second', now + 59_999], ['third', now + 119_999]]) {
    const result = submitDanmaku('同一句话', '1.2.3.4', clientId, settings, timestamp);
    assert.equal(result.ok, true);
    assert.equal(result.danmaku.review.status, 'approved');
  }

  const repeated = new DataStore().getPublicDanmakus();
  assert.equal(repeated.length, 2);
  assert.deepEqual(repeated.map(item => item.repeatCount), [1, 2]);
});

test('服务端事务失败时限流计数、弹幕和审核记录一起回滚', () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const db = getDatabase();
  db.exec("CREATE TRIGGER fail_review BEFORE INSERT ON danmaku_reviews BEGIN SELECT RAISE(ABORT, 'review failure'); END;");
  assert.throws(() => submitDanmaku('加油', '1.2.3.4', 'same-client'), /review failure/);
  for (const table of ['danmakus', 'danmaku_reviews', 'danmaku_rate_events']) {
    assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n, 0);
  }
  db.exec('DROP TRIGGER fail_review');
  assert.equal(submitDanmaku('加油', '1.2.3.4', 'same-client').ok, true);
});

test('有效提交统一成功，不泄漏限流或审核结果；拦截计数只有管理员可见', async () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const api = require(path.join(compiled, 'app/api/danmaku/route.js'));
  const url = 'https://festival.example/api/danmaku';
  let cookie = '';
  const post = async (content, extra = {}) => api.POST(new Request(url, { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Real-IP': '1.2.3.4', ...(cookie ? { Cookie: cookie } : {}), ...extra },
    body: JSON.stringify({ content }) }));
  const first = await post('加油！');
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { success: true });
  const setCookie = first.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /SameSite=lax/i);
  cookie = setCookie.split(';')[0];
  const second = await post('其他内容');
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { success: true });
  assert.equal(second.headers.get('retry-after'), null);
  const third = await post('加油！');
  assert.deepEqual(await third.json(), { success: true });
  new DataStore().banIp('::ffff:102:304');
  const banned = await post('封禁后提交');
  assert.deepEqual(await banned.json(), { success: true });
  assert.deepEqual(getDanmakuGuardStats(), { day: getDanmakuGuardStats().day, rateLimited: 2, duplicates: 0, banned: 1 });
  assert.deepEqual(new DataStore().getPublicDanmakus(), []);
  assert.equal(new DataStore().getDanmakus().stats.rejected, 1);
  assert.equal(new DataStore().getDanmakus().stats.total, 1);
});

test('入口 IP 校验忽略伪造 X-Forwarded-For，生产环境缺失真实 IP 时拒绝提交', async t => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const original = process.env.NODE_ENV;
  t.after(() => { if (original === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = original; });
  process.env.NODE_ENV = 'production';
  const url = 'https://festival.example/api/danmaku';
  assert.equal(getDanmakuClientIp(new Request(url, { headers: { 'X-Forwarded-For': '8.8.8.8' } })), null);
  assert.equal(getDanmakuClientIp(new Request(url, { headers: { 'X-Real-IP': '1.2.3.4', 'X-Forwarded-For': '8.8.8.8' } })), '1.2.3.4');
  const api = require(path.join(compiled, 'app/api/danmaku/route.js'));
  for (const headers of [{}, { 'X-Real-IP': '1.2.3.4, 8.8.8.8' }]) {
    const result = await api.POST(new Request(url, { method: 'POST', headers, body: JSON.stringify({ content: '加油' }) }));
    assert.equal(result.status, 503);
  }
  assert.equal(new DataStore().getDanmakus().stats.total, 0);
  process.env.NODE_ENV = 'development';
  assert.equal(getDanmakuClientIp(new Request(url)), '127.0.0.1');
  const client = getDanmakuClientId(new Request(url));
  assert.match(client, /^[\da-f-]{36}$/);
  assert.equal(getDanmakuClientId(new Request(url, { headers: { cookie: `test=a; ${DANMAKU_CLIENT_COOKIE}=${client}` } })), client);
  assert.notEqual(getDanmakuClientId(new Request(url, { headers: { cookie: `${DANMAKU_CLIENT_COOKIE}=fake` } })), 'fake');
});

test('弹幕接口检查 JSON 和实际请求体大小，超大流式请求不写入数据库', async () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const api = require(path.join(compiled, 'app/api/danmaku/route.js'));
  const url = 'http://localhost/api/danmaku';
  for (const body of ['{', 'null', '[]', JSON.stringify({ content: 12 }), JSON.stringify({ content: '  ' }), JSON.stringify({ content: '字'.repeat(21) }), JSON.stringify({ content: 'a'.repeat(41) })]) {
    const response = await api.POST(new Request(url, { method: 'POST', headers: { 'X-Real-IP': '1.2.3.4' }, body }));
    assert.equal(response.status, 400, body);
  }
  for (const content of ['字'.repeat(20), 'a'.repeat(40), '😀'.repeat(40)]) {
    const response = await api.POST(new Request(url, { method: 'POST', headers: { 'X-Real-IP': '1.2.3.4' }, body: JSON.stringify({ content }) }));
    assert.equal(response.status, 200);
  }
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode('x'.repeat(4097))); controller.close(); } });
  const response = await api.POST(new Request(url, { method: 'POST', headers: { 'X-Real-IP': '1.2.3.4', 'Content-Length': '1' }, body: stream, duplex: 'half' }));
  assert.equal(response.status, 413);
  assert.equal(new DataStore().getDanmakus().stats.total, 3);
});

test('后台规则接口鉴权、校验、试审不发布；保存即时生效，旧审核状态保留', async () => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const api = require(path.join(compiled, 'app/api/admin/danmaku-settings/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  const url = 'http://localhost/api/admin/danmaku-settings';
  for (const method of ['GET', 'PUT', 'POST']) assert.equal((await api[method](new Request(url, { method }))).status, 401);
  const guest = { Authorization: `Bearer ${generateToken({ role: 'guest' })}` };
  assert.equal((await api.GET(new Request(url, { headers: guest }))).status, 401);
  const headers = { Authorization: `Bearer ${generateToken({ role: 'admin' })}`, 'Content-Type': 'application/json' };
  const settings = (await (await api.GET(new Request(url, { headers }))).json()).settings;
  const first = submitDanmaku('尚未允许的短句', '1.2.3.4', 'old-client').danmaku;
  for (const bad of [null, {}, { ...settings, rateLimit: { ...settings.rateLimit, ipPerMinute: 0 } }, { ...settings, moderation: { ...settings.moderation, allowPhrases: ['!!!'] } }]) {
    const response = await api.PUT(new Request(url, { method: 'PUT', headers, body: JSON.stringify(bad) }));
    assert.equal(response.status, 400);
  }
  settings.moderation.allowPhrases = ['尚未允许的短句'];
  settings.rateLimit.ipPerMinute = 800;
  assert.equal((await api.POST(new Request(url, { method: 'POST', headers, body: 'null' }))).status, 400);
  const preview = await api.POST(new Request(url, { method: 'POST', headers, body: JSON.stringify({ content: '尚未允许的短句', settings }) }));
  assert.equal((await preview.json()).review.status, 'approved');
  assert.equal(new DataStore().getDanmakus().stats.total, 1);
  assert.equal(getDanmakuSettings().rateLimit.ipPerMinute, 300);
  assert.equal((await api.PUT(new Request(url, { method: 'PUT', headers, body: JSON.stringify(settings) }))).status, 200);
  assert.equal(getDanmakuSettings().rateLimit.ipPerMinute, 800);
  const next = submitDanmaku('尚未允许的短句', '1.2.3.4', 'new-client').danmaku;
  assert.equal(next.censor, true);
  assert.equal(new DataStore().getDanmakus(1, 50, 'pending').danmakus[0].id, first.id);
  assert.equal(new DataStore().getPublicDanmakus()[0].id, next.id);
  settings.moderation.enabled = false;
  settings.rateLimit.enabled = false;
  saveDanmakuSettings(settings);
  assert.equal(submitDanmaku('尚未允许的短句', '1.2.3.4', 'new-client').danmaku.censor, false);
  assert.equal(submitDanmaku('尚未允许的短句', '1.2.3.4', 'new-client').ok, true);
  assert.throws(() => validateDanmakuSettings({ ...settings, moderation: { ...settings.moderation, blockTerms: ['.'] } }));
});

test('多个进程同时提交时 IP 配额不可超卖，自动审核与限流统计保持一致', async () => {
  const directory = fixture();
  setDanmakuSubmissionOpen(true);
  const settings = getDanmakuSettings();
  settings.rateLimit.ipPerMinute = 7;
  saveDanmakuSettings(settings);
  const code = `const {submitDanmaku}=require(${JSON.stringify(path.join(compiled, 'lib/danmakuGuard.js'))});const {randomUUID}=require('node:crypto');for(let i=0;i<20;i++)submitDanmaku('加油','1.2.3.4',randomUUID());`;
  await Promise.all(Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', code], { env: { ...process.env, LVEYING_DATA_DIR: directory }, stdio: ['ignore', 'ignore', 'pipe'] });
    let error = '';
    child.stderr.on('data', chunk => { error += chunk; });
    child.on('error', reject);
    child.on('exit', status => status === 0 ? resolve() : reject(new Error(error)));
  })));
  assert.equal(new DataStore().getDanmakus().stats.total, 7);
  assert.equal(new DataStore().getPublicDanmakus().length, 1);
  assert.equal(getDatabase().prepare('SELECT COUNT(*) AS n FROM danmaku_rate_events').get().n, 7);
  assert.equal(getDanmakuGuardStats().rateLimited, 73);
});

test('已迁移的 SQLite 自动补充审核和限流表，不重新导入 JSON 或修改已有结果', () => {
  const directory = fixture();
  const store = new DataStore();
  const old = store.addDanmaku('历史弹幕');
  store.updateDanmakuCensor(old.id, true);
  const db = getDatabase();
  db.exec('DROP TABLE danmaku_reviews; DROP TABLE danmaku_rate_events; DROP TABLE danmaku_guard_counters;');
  db.close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  const upgraded = getDatabase();
  assert.equal(store.getPublicDanmakus()[0].id, old.id);
  assert.equal(upgraded.prepare('SELECT COUNT(*) AS n FROM danmaku_reviews').get().n, 0);
  assert.deepEqual(submitDanmaku('加油', '1.2.3.4', 'after-upgrade'), { ok: false, reason: 'closed' });
  setDanmakuSubmissionOpen(true);
  assert.equal(submitDanmaku('加油', '1.2.3.4', 'after-upgrade').ok, true);
  assert.equal(store.getDanmakus().stats.approved, 2);
});

test('四位票号统一补零，新开奖限于四位，旧记录及其重试保留原号', () => {
  assert.deepEqual([0, 9, 719, 9999, 10719].map(formatNumber), ['0000', '0009', '0719', '9999', '10719']);
  fixture();
  const store = new DataStore();
  const config = { minNumber: 9999, maxNumber: 9999, count: 1, title: '测试奖' };
  const oldConfig = { ...config, maxNumber: 19999 };
  assert.throws(() => store.updateLotteryConfig(oldConfig), /9999/);
  assert.throws(() => store.drawLottery('outside', oldConfig), /9999/);
  assert.deepEqual(store.drawLottery('ceiling', config, 'first').numbers, [9999]);
  const db = getDatabase();
  db.prepare('UPDATE lottery_draw_requests SET config = ? WHERE result_id = ?').run(JSON.stringify(oldConfig), 'ceiling');
  db.prepare('UPDATE lottery_results SET numbers = ? WHERE id = ?').run('[10719]', 'ceiling');
  assert.deepEqual(store.drawLottery('ceiling', oldConfig, 'first').numbers, [10719]);
  assert.deepEqual(store.getLatestLotteryResult().numbers.map(formatNumber), ['10719']);

  const grandConfig = { minNumber: 0, maxNumber: 2, count: 2, title: '特等奖' };
  store.updateLotteryConfig(grandConfig);
  const grand = store.drawLottery('grand', grandConfig, 'grand');
  const original = grand.numbers[0];
  const setLegacyRange = () => db.prepare("UPDATE settings SET value = ? WHERE key = 'lottery_config'")
    .run(JSON.stringify({ ...grandConfig, maxNumber: 19999 }));
  setLegacyRange();
  assert.throws(() => store.updateGrandTicket(grand.id, original, 'withdraw', '无有效票'), /9999/);
  assert.equal(store.getStageAwards().grand.pendingTicket, undefined);
  store.updateLotteryConfig(grandConfig);
  store.updateGrandTicket(grand.id, original, 'withdraw', '无有效票');
  setLegacyRange();
  assert.throws(() => store.updateGrandTicket(grand.id, original, 'replace', ''), /9999/);
  assert.equal(store.getStageAwards().grand.pendingTicket, original);
  store.updateLotteryConfig(grandConfig);
  assert.equal(store.updateGrandTicket(grand.id, original, 'replace', '').numbers[0], 3 - grand.numbers[0] - grand.numbers[1]);
});

test('服务端抽奖排除历史号码、跨批次去重、请求幂等，并且揭晓前不公开', () => {
  const legacy = structuredClone(defaultData);
  legacy.lotteryResults = [{ id: 'legacy', title: '旧奖', numbers: [2, 4], timestamp: 10 }];
  fixture(legacy);
  const store = new DataStore();
  const config = { minNumber: 1, maxNumber: 8, count: 4, title: '自定义奖项' };
  const first = store.drawLottery('first', config);
  assert.equal(new Set(first.numbers).size, 4);
  assert.ok(first.numbers.every(n => n >= 1 && n <= 8 && n !== 2 && n !== 4));
  assert.deepEqual(store.drawLottery('first', config), first);
  assert.throws(() => store.drawLottery('first', { ...config, maxNumber: 9 }), /冲突/);
  assert.equal(store.getAllLotteryResults().length, 1);
  assert.equal(store.getLatestLotteryResult().id, 'legacy');
  assert.equal(store.getUnpublishedLotteryResult().id, 'first');
  assert.throws(() => store.drawLottery('other', config), /未揭晓/);
  assert.equal(store.revealLotteryResult('first'), true);
  assert.equal(store.revealLotteryResult('first'), true);
  assert.equal(store.getAllLotteryResults()[0].id, 'first');
  const second = store.drawLottery('second', { ...config, count: 2 });
  assert.equal(new Set([2, 4, ...first.numbers, ...second.numbers]).size, 8);
  store.revealLotteryResult('second');
  assert.throws(() => store.drawLottery('third', { ...config, count: 1 }), /不足/);
  assert.equal(store.getAllLotteryResults().length, 3);
  assert.throws(() => store.drawLottery('bad', { ...config, count: -1 }), /有效/);
});

test('抽奖 API 鉴权，禁止客户端直接提交号码，结果在揭晓后公开', async () => {
  fixture();
  const api = require(path.join(compiled, 'app/api/lottery/draw/route.js'));
  const history = require(path.join(compiled, 'app/api/lottery/history/route.js'));
  const resultApi = require(path.join(compiled, 'app/api/lottery/result/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  const url = 'http://localhost/api/lottery/draw';
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${generateToken({ username: 'admin', role: 'admin' })}` };
  const body = JSON.stringify({ id: require('node:crypto').randomUUID(), config: { minNumber: 1, maxNumber: 3, count: 2, title: '测试奖' } });
  assert.equal((await api.POST(new Request(url, { method: 'POST', body }))).status, 401);
  assert.equal((await resultApi.POST(new Request(url, { method: 'POST', headers, body: JSON.stringify({ title: '伪造', numbers: [1] }) }))).status, 405);
  const drawn = await (await api.POST(new Request(url, { method: 'POST', headers, body }))).json();
  assert.equal((await (await history.GET(new Request('http://localhost/api/lottery/history'))).json()).history.length, 0);
  assert.equal((await (await api.GET(new Request(url, { headers }))).json()).result.id, drawn.result.id);
  assert.equal((await api.PUT(new Request(url, { method: 'PUT', headers, body: JSON.stringify({ id: drawn.result.id }) }))).status, 200);
  assert.deepEqual((await (await history.GET(new Request('http://localhost/api/lottery/history'))).json()).history[0].numbers, drawn.result.numbers);
});

test('多个进程同时抽奖时只能有一个未揭晓批次，号码不会被重复分配', async () => {
  const directory = fixture();
  new DataStore().getLotteryConfig();
  const code = `const {DataStore}=require(${JSON.stringify(path.join(compiled, 'lib/dataStore.js'))});const {randomUUID}=require('node:crypto');try{new DataStore().drawLottery(randomUUID(),{minNumber:1,maxNumber:10,count:5,title:'并发'})}catch(e){process.exitCode=e.message.includes('未揭晓')?7:8}`;
  const statuses = await Promise.all(Array.from({ length: 4 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['-e', code], { env: { ...process.env, LVEYING_DATA_DIR: directory }, stdio: 'ignore' });
    child.on('error', reject);
    child.on('close', resolve);
  })));
  assert.equal(statuses.filter(x => x === 0).length, 1, JSON.stringify(statuses));
  assert.equal(statuses.filter(x => x === 7).length, 3);
  assert.equal(new DataStore().getUnpublishedLotteryResult().numbers.length, 5);
});


test('逐个揭晓进度持久化、单调递增，作废记录保留且不再参与抽取', () => {
  fixture();
  const store = new DataStore();
  const config = { minNumber: 1, maxNumber: 4, count: 2, title: '测试奖' };
  const batch = store.drawLottery('batch', config);
  assert.deepEqual(store.getAllLotteryResults(), []);
  assert.throws(() => store.invalidateLotteryResult('batch', '核验失败'), /单人/);
  store.revealLotteryResult('batch', 1);
  assert.deepEqual(new DataStore().getAllLotteryResults()[0].numbers, batch.numbers.slice(0, 1));
  store.revealLotteryResult('batch', 0);
  assert.equal(new DataStore().getUnpublishedLotteryResult().revealedCount, 1);
  store.revealLotteryResult('batch', 2);
  assert.equal(store.getUnpublishedLotteryResult(), null);
  const single = store.drawLottery('single', { ...config, count: 1 });
  assert.throws(() => store.invalidateLotteryResult('single', '核验失败'), /揭晓/);
  store.revealLotteryResult('single', 1);
  store.invalidateLotteryResult('single', '核验失败');
  store.invalidateLotteryResult('single', '核验失败');
  assert.equal(store.getAllLotteryResults().some(r => r.id === 'single'), false);
  assert.equal(store.getAllLotteryResults(true).find(r => r.id === 'single').invalidReason, '核验失败');
  const retry = store.drawLottery('retry', { ...config, count: 1 });
  assert.equal(new Set([...batch.numbers, ...single.numbers, ...retry.numbers]).size, 4);
});

test('四档现场开奖一次提交即公开，两个导播台和刷新均读取同一批结果', () => {
  fixture();
  const store = new DataStore();
  const config = { minNumber: 0, maxNumber: 43, count: 30, title: '三等奖' };
  store.updateLotteryConfig({ awardCounts: { third: 30, second: 10, first: 3, grand: 1 } });
  assert.equal(new DataStore().getLotteryConfig().awardCounts.third, 30);
  assert.throws(() => store.updateLotteryConfig({ awardCounts: { grand: 0 } }), /名额/);
  const first = store.drawLottery('third-director', config, 'third');
  assert.deepEqual(new DataStore().getLatestLotteryResult().numbers, first.numbers);
  assert.deepEqual(store.drawLottery('third-retry', { ...config, count: 1 }, 'third'), first);
  const all = [...first.numbers];
  for (const [key, title, count] of [['second', '二等奖', 10], ['first', '一等奖', 3], ['grand', '特等奖', 1]]) {
    all.push(...store.drawLottery(key, { ...config, title, count }, key).numbers);
  }
  assert.equal(store.getAllLotteryResults().length, 4);
  assert.equal(new Set(all).size, 44);
  assert.deepEqual(new DataStore().getStageAwards().third, first);
  assert.equal(store.getUnpublishedLotteryResult(), null);
  store.invalidateLotteryResult('grand', '核券无效');
  assert.equal(store.getStageAwards().grand, undefined);
  assert.throws(() => store.drawLottery('grand', { ...config, title: '特等奖', count: 1 }, 'grand'), /失效/);
  assert.throws(() => store.drawLottery('new-grand', { ...config, title: '特等奖', count: 1 }, 'grand'), /不足/);
  store.clearAllLotteryResults();
  assert.deepEqual(store.getStageAwards(), {});
});

test('多人核券作废一张，公开名单与投影保留其他席位，重试和刷新不会再次补抽', () => {
  fixture();
  const store = new DataStore();
  const config = store.updateLotteryConfig({ minNumber: 0, maxNumber: 3, count: 3, title: '现场特等奖' });
  const original = store.drawLottery('grand-many', config, 'grand');
  const [one, invalid, three] = original.numbers;
  assert.throws(() => store.updateGrandTicket(original.id, invalid, 'replace', ''), /先确认/);
  const pending = store.updateGrandTicket(original.id, invalid, 'withdraw', '现场无有效票');
  assert.deepEqual(new DataStore().getStageAwards().grand, pending);
  assert.deepEqual(store.updateGrandTicket(original.id, invalid, 'withdraw', '重复请求'), pending);
  assert.throws(() => store.updateGrandTicket(original.id, three, 'withdraw', '另一席'), /先完成/);
  assert.deepEqual(store.getAllLotteryResults()[0].numbers, [one, three]);
  assert.equal(store.getAllLotteryResults()[0].pendingTicket, undefined);
  const state = { ...initialStage, scene: 15, result: pending, revealed: 3,
    rolling: true, revealOrder: [2,0,1], usedNumbers: original.numbers };
  const view = buildStageView(state, config, null);
  assert.deepEqual(view.slots, [null,three,one]);
  assert.equal(view.replacementSlot, 0);
  assert.deepEqual(view.excluded, original.numbers);
  const result = new DataStore().updateGrandTicket(original.id, invalid, 'replace', '');
  assert.deepEqual(store.updateGrandTicket(original.id, invalid, 'replace', ''), result);
  assert.deepEqual(store.updateGrandTicket(original.id, invalid, 'withdraw', '迟到的请求'), result);
  assert.deepEqual(result.numbers, [one,6-one-invalid-three,three]);
  assert.deepEqual(store.getStageAwards().grand, result);
  assert.deepEqual(store.getAllLotteryResults()[0].numbers, result.numbers);
  const audit = store.getAllLotteryResults(true).find(r => r.invalidatedAt);
  assert.deepEqual(audit.numbers, [invalid]); assert.equal(audit.invalidReason, '现场无有效票');
  assert.equal(audit.replacementNumber, result.numbers[1]); assert(audit.replacedAt >= audit.invalidatedAt);
  assert.throws(() => store.updateGrandTicket(original.id, three, 'withdraw', '再次核验'), /已无可抽/);
  assert.throws(() => store.drawLottery('extra', { ...config,count:1 }, 'first'), /不足/);
  store.clearAllLotteryResults();
  assert.equal(store.drawLottery('fresh',{...config,count:4},'grand').numbers.length,4);
});

test('随机揭晓位置不重复，部分揭晓、刷新和全部揭晓均保持已有位置', () => {
  const random = Math.random;
  let order;
  try {
    Math.random = () => 0;
    order = createRevealOrder(5);
  } finally { Math.random = random; }
  assert.deepEqual(order, [1, 2, 3, 4, 0]);
  assert.deepEqual([...order].sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  assert.deepEqual(createRevealOrder(1), [0]);
  const config = { minNumber: 1, maxNumber: 2000, count: 5, title: '测试奖' };
  const result = { id: 'random-slots', title: config.title, numbers: [301, 302, 303, 304, 305], timestamp: 1 };
  let state = { ...initialStage, scene: 2, result, revealed: 1, revealOrder: order };
  const first = buildStageView(state, config, null);
  assert.deepEqual(first.slots, [null, 301, null, null, null]);
  assert.deepEqual(buildStageView(JSON.parse(JSON.stringify(state)), config, null), first);
  for (let revealed = 2; revealed <= result.numbers.length; revealed++) {
    const before = buildStageView(state, config, null).slots;
    state = { ...state, revealed };
    const after = buildStageView(state, config, null).slots;
    assert.equal(after.filter(n => n !== null).length, revealed);
    before.forEach((n, i) => { if (n !== null) assert.equal(after[i], n); });
  }
  assert.deepEqual(buildStageView(state, config, null).slots, [305, 301, 302, 303, 304]);
  assert.deepEqual(result.numbers, [301, 302, 303, 304, 305]);
});

test('抽奖初始大屏停在开场待命画面，空格启动标志同步给纯净大屏', () => {
  const config = { minNumber: 1, maxNumber: 2000, count: 3, title: '测试奖' };
  const standby = buildStageView(initialStage, config, null);
  assert.equal(standby.scene, 0);
  assert.equal(standby.started, false);

  const playing = buildStageView({ ...initialStage, started: true, cueStartedAt: Date.now() }, config, null);
  assert.equal(playing.started, true);

  const legacy = { ...initialStage };
  delete legacy.started;
  assert.equal(buildStageView(legacy, config, null).started, true);
});

test('纯净大屏快照在滚动、加密、等待揭晓时不包含隐藏中奖号码或管理员请求', () => {
  const config = { minNumber: 1, maxNumber: 2000, count: 3, title: '测试奖' };
  const result = { id: 'secret-batch', title: config.title, numbers: [1871, 1872, 1873], timestamp: 1 };
  const state = { ...initialStage, scene: 2, result, revealed: 0, revealOrder: [2, 0, 1], request: { id: result.id, config } };
  for (const view of [
    buildStageView({ ...state, rolling: true }, config, null),
    buildStageView({ ...state, revealed: 3 }, config, 100),
    buildStageView(state, config, null),
  ]) {
    assert.deepEqual(view.slots, [null, null, null]);
    assert.deepEqual(view.heroNumbers, []);
    assert.equal('request' in view, false);
    assert.equal('result' in view, false);
    result.numbers.forEach(n => assert.equal(JSON.stringify(view).includes(String(n)), false));
  }
  const partial = buildStageView({ ...state, revealed: 1 }, config, null);
  assert.deepEqual(partial.slots, [null, null, 1871]);
  assert.equal(JSON.stringify(partial).includes('1872'), false);
  assert.equal(JSON.stringify(partial).includes('1873'), false);
});

test('旧批次保留顺序，台上互动只展示已揭晓号码，编辑无效人数不会使大屏崩溃', () => {
  const config = { minNumber: 1, maxNumber: 2000, count: 3, title: '测试奖' };
  const result = { id: 'legacy', title: config.title, numbers: [71, 72, 73], timestamp: 1 };
  const state = { ...initialStage, scene: 2, result, revealed: 2 };
  assert.deepEqual(buildStageView(state, config, null).slots, [71, 72, null]);
  assert.deepEqual(buildStageView({ ...state, scene: 16 }, config, null).heroNumbers, [71, 72]);
  assert.deepEqual(buildStageView({ ...state, scene: 16 }, config, 100).heroNumbers, []);
  assert.equal(buildStageView({ ...initialStage, scene: 2, drafts: { 2: { title: '编辑中', count: 2.5 } } }, config, null).slots.length, 2);
});

test('旧批次升级只打乱未揭晓位置，恢复新批次时不会重新打乱', () => {
  const random = Math.random;
  let order;
  try {
    Math.random = () => 0;
    order = restoreRevealOrder(5, 2);
  } finally { Math.random = random; }
  assert.deepEqual(order, [0, 1, 3, 4, 2]);
  assert.deepEqual(restoreRevealOrder(5, 3, order), order);
  assert.deepEqual(restoreRevealOrder(5, 5), [0, 1, 2, 3, 4]);
});

test('特等奖从揭晓转入核券时保留同一组位置，重播或遮挡时不提前亮号', () => {
  const config = { minNumber: 0, maxNumber: 999, count: 3, title: '特等奖' };
  const result = { id: 'verification', title: config.title, numbers: [0, 74, 508], timestamp: 1 };
  const state = { ...initialStage, scene: 15, result, revealed: 3, revealOrder: [2, 0, 1] };
  const slots = buildStageView(state, config, null).slots;
  const verification = { ...state, scene: 16 };
  assert.deepEqual(slots, [74, 508, 0]);
  assert.deepEqual(buildStageView(verification, config, null).heroNumbers, slots);
  assert.deepEqual(buildStageView({ ...verification, revealed: 2 }, config, null).heroNumbers, [74, 0]);
  assert.deepEqual(buildStageView({ ...verification, rolling: true }, config, null).heroNumbers, []);
  assert.deepEqual(buildStageView(verification, config, 100).heroNumbers, []);
});

test('随机揭晓每一步只公开对应号码，服务端恢复进度后大屏仍保留同一布局', () => {
  const directory = fixture();
  const store = new DataStore();
  const config = { minNumber: 1, maxNumber: 2000, count: 5, title: '测试奖' };
  const result = store.drawLottery('random-recovery', config);
  const state = { ...initialStage, scene: 2, result, revealed: 0, revealOrder: [3, 0, 4, 1, 2] };
  assert.equal(store.getLatestLotteryResult(), null);
  let before = Array(5).fill(null);
  for (let count = 1; count <= result.numbers.length; count++) {
    store.revealLotteryResult(result.id, count);
    const publicNumbers = store.getLatestLotteryResult().numbers;
    assert.deepEqual(publicNumbers, result.numbers.slice(0, count));
    const view = buildStageView({ ...state, revealed: count }, config, null);
    assert.deepEqual(view.slots.filter(n => n !== null).sort((a, b) => a - b), [...publicNumbers].sort((a, b) => a - b));
    before.forEach((n, i) => { if (n !== null) assert.equal(view.slots[i], n); });
    before = view.slots;
    if (count === 2) {
      getDatabase().close();
      globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
      const recovered = new DataStore().getUnpublishedLotteryResult();
      const restored = JSON.parse(JSON.stringify(state));
      assert.deepEqual(buildStageView({ ...restored, result: recovered, revealed: recovered.revealedCount }, config, null), view);
    }
  }
  assert.equal(store.getUnpublishedLotteryResult(), null);
});

test('一等奖整批开奖，重试和刷新保持完整结果', () => {
  const directory = fixture();
  const store = new DataStore();
  const config = { minNumber: 1, maxNumber: 20, count: 3, title: '一等奖' };
  const drawn = store.drawLottery('first-step', config, 'first', 1);
  assert.equal(drawn.numbers.length, 3);
  assert.equal(drawn.revealedCount, undefined);
  assert.deepEqual(store.drawLottery('first-step', config, 'first', 1), drawn);
  assert.deepEqual(store.getAllLotteryResults()[0].numbers, drawn.numbers);
  assert.equal(store.getStageAwards().first.revealedCount, undefined);
  assert.equal(store.getUnpublishedLotteryResult(), null);
  store.revealLotteryResult('first-step', 1);
  assert.deepEqual(store.getAllLotteryResults()[0].numbers, drawn.numbers);
  getDatabase().close();
  globalThis.lveyingDatabases.delete(path.join(directory, 'lveying.sqlite'));
  const reopened = new DataStore();
  assert.deepEqual(reopened.getStageAwards().first.numbers, drawn.numbers);
});

test('中转 AI 试审、建议、自动发布和失败兜底，迟到的结果不能覆盖人工决定', async t => {
  fixture();
  setDanmakuSubmissionOpen(true);
  const { POST: send } = require(path.join(compiled, 'app/api/danmaku/route.js'));
  const { POST: preview } = require(path.join(compiled, 'app/api/admin/danmaku-settings/route.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  configureAi(t, {
    DANMAKU_AI_MODE: 'shadow',
    DANMAKU_AI_BASE_URL: 'https://relay.example.test/v1/',
    DANMAKU_AI_API_KEY: 'test-key',
    DANMAKU_AI_MODEL: 'test-model',
  });
  const store = new DataStore();
  const response = content => Response.json({ choices: [{ finish_reason: 'stop', message: { content } }] });
  let release;
  let calls = 0;
  let lastManualExamples = [];
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls++;
    const body = JSON.parse(init.body);
    assert.equal(String(url), 'https://relay.example.test/v1/chat/completions');
    assert.equal(init.headers.Authorization, 'Bearer test-key');
    assert.equal(body.model, 'test-model');
    const requestData = JSON.parse(body.messages[1].content);
    const content = requestData.content;
    lastManualExamples = requestData.manualExamples;
    if (content === '等待人工') return new Promise(resolve => { release = resolve; });
    if (content === '接口异常') return new Response(null, { status: 429 });
    if (content === '返回格式错误') return response('cheer. 多余解释');
    if (content === '明确删除测试' || content === 'shadow明确删除测试' || content === '明示违规内容') return response('problem');
    if (content === '抽奖什么时候开始') return response('manual');
    if (content === '中奖结果是真的吗？') return response('manual');
    return response('cheer');
  });
  const sendText = async content => {
    const res = await send(new Request('http://localhost/api/danmaku', {
      method: 'POST', headers: { 'X-Real-IP': '1.2.3.4' }, body: JSON.stringify({ content }),
    }));
    assert.deepEqual(await res.json(), { success: true });
    await new Promise(resolve => setImmediate(resolve));
    return store.getDanmakus().danmakus.find(item => item.content === content);
  };
  const headers = { Authorization: 'Bearer ' + generateToken({ role: 'admin' }) };
  const previewRes = await preview(new Request('http://localhost/api/admin/danmaku-settings', {
    method: 'POST', headers, body: JSON.stringify({ content: '试审一条新祝福', settings: getDanmakuSettings() }),
  }));
  assert.equal((await previewRes.json()).review.status, 'approved');
  assert.equal(store.getDanmakus().stats.total, 0);

  assert.match((await sendText('演出特别精彩')).review.reason, /建议通过/);
  assert.match((await sendText('shadow明确删除测试')).review.reason, /建议删除/);
  assert.equal(store.getDanmakus().danmakus.find(item => item.content === 'shadow明确删除测试').review.status, 'pending');
  assert.deepEqual(store.getCensoredDanmakus(), []);
  process.env.DANMAKU_AI_MODE = 'auto';
  assert.equal((await sendText('合唱太好听了')).review.status, 'approved');
  const rejectedByAi = await sendText('明确删除测试');
  assert.equal(rejectedByAi.review.status, 'rejected');
  const rejectedByLocalRule = await sendText('抽奖有黑.幕');
  assert.equal(rejectedByLocalRule.review.status, 'rejected');
  assert.deepEqual(store.getDanmakus(1, 50, 'rejected').danmakus.map(item => item.content).sort(), ['抽奖有黑.幕', '明确删除测试']);
  const callsBeforeNeutralQuestion = calls;
  assert.equal((await sendText('抽奖什么时候开始')).review.status, 'pending');
  assert.equal(calls, callsBeforeNeutralQuestion + 1);
  assert.match((await sendText('接口异常')).review.reason, /429/);
  assert.equal((await sendText('返回格式错误')).review.status, 'pending');
  const callsBeforeDispute = calls;
  assert.equal((await sendText('中奖结果是真的吗？')).review.status, 'pending');
  assert.equal(calls, callsBeforeDispute + 1);

  const pending = await sendText('等待人工');
  assert.equal(pending.review.status, 'pending');
  store.updateDanmakuReview(pending.id, 'rejected');
  release(response('cheer'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(store.getDanmakus().danmakus.find(item => item.id === pending.id).review.source, 'manual');
  assert.deepEqual(store.getCensoredDanmakus().map(item => item.content), ['合唱太好听了']);
  assert.equal(store.getDanmakus().danmakus.some(item => item.content === '明确删除测试'), true);
  store.updateDanmakuReview(store.getDanmakus().danmakus.find(item => item.content === '演出特别精彩').id, 'approved');
  await sendText('用于检查人工样例的弹幕');
  assert.ok(lastManualExamples.some(example => example.content === '等待人工' && example.decision === 'rejected'));
  assert.ok(lastManualExamples.some(example => example.content === '演出特别精彩' && example.decision === 'approved'));
  assert.equal(fetchMock.mock.callCount(), calls);
});

test('AI 多次拦截限制单浏览器，共用 IP 需启用且达到违规数量和占比才临时限制', t => {
  fixture();
  setDanmakuSubmissionOpen(true);
  configureAi(t, { DANMAKU_AI_MODE: 'auto', DANMAKU_AI_IP_COOLDOWN: 'false' });
  const store = new DataStore();
  const ip = '1.2.3.4';
  const now = Date.now();
  const reject = (clientId, index) => {
    const result = submitDanmaku(`模拟违规 ${index}`, ip, clientId, undefined, now + 6000 * index);
    assert.equal(result.ok, true);
    saveDanmakuAiReview(result.danmaku, clientId, { status: 'rejected', source: 'auto', reason: 'AI · 测试' }, now + 6000 * index);
    const rejected = new DataStore().getDanmakus(1, 50, 'rejected').danmakus;
    assert.equal(rejected.some(item => item.id === result.danmaku.id), true);
  };
  for (let i = 0; i < 3; i++) reject('browser', i);
  assert.equal(submitDanmaku('另一条消息', ip, 'browser', undefined, now + 18000).reason, 'banned');
  for (let i = 3; i < 21; i++) reject(`browser-${i}`, i);
  assert.equal(submitDanmaku('加油', ip, 'neighbor', undefined, now + 126000).ok, true);
  assert.deepEqual(store.getTemporaryIpBans(now + 126000), {});

  process.env.DANMAKU_AI_IP_COOLDOWN = 'true';
  for (let i = 0; i < 10; i++) assert.equal(submitDanmaku('加油', ip, `neighbor-${i}`, undefined, now + 126000).ok, true);
  reject('other', 22);
  assert.deepEqual(store.getTemporaryIpBans(now + 132000), {});
  for (let i = 23; i <= 44; i++) reject(`browser-${i}`, i);
  assert.equal(submitDanmaku('加油', ip, 'another-neighbor', undefined, now + 276000).reason, 'banned');
  assert.ok(store.getTemporaryIpBans(now + 276000)[ip] > now + 276000);
  assert.deepEqual(store.getTemporaryIpBans(now + 400000), {});
  assert.equal(store.unbanIp(ip), true);
  assert.equal(submitDanmaku('加油', ip, 'another-neighbor', undefined, now + 276000).ok, true);
  assert.ok(store.getCensoredDanmakus().some(item => item.content === '加油'));
});

test('管理员可在已有数据库发布和删除首页宣传链接，阻止无权限修改和覆盖其他管理员的更新', async () => {
  fixture(structuredClone(defaultData));
  const store = new DataStore();
  assert.equal(store.getPrograms().length, 5);
  const { GET, PUT } = require(path.join(compiled, 'app/api/admin/homepage/route.js'));
  const { getHomepageLinks, getFestivalVideo } = require(path.join(compiled, 'lib/homepageLinks.js'));
  const { generateToken } = require(path.join(compiled, 'lib/auth.js'));
  const endpoint = 'http://localhost/api/admin/homepage';
  const headers = { Authorization: 'Bearer ' + generateToken({ username: 'admin', role: 'admin' }), 'Content-Type': 'application/json' };
  const update = (body, requestHeaders = headers) => PUT(new Request(endpoint, {
    method: 'PUT', headers: requestHeaders, body: JSON.stringify(body),
  }));
  assert.equal((await GET(new Request(endpoint))).status, 401);
  const initial = (await (await GET(new Request(endpoint, { headers }))).json()).settings;
  assert.equal(initial.revision, 0);
  assert.equal(initial.articles[0].url, 'https://mp.weixin.qq.com/s/XWFjhVA0owJOyT6FdT_W_Q');

  const draft = {
    ...initial,
    videoUrl: 'https://cdn.example.test/festival-trailer.mp4?version=1',
    articles: [...initial.articles, { title: ' 新推送 ', url: 'https://mp.weixin.qq.com/s/sample-article' }],
  };
  assert.equal((await update(draft, {})).status, 401);
  assert.equal((await update({ ...draft, videoUrl: 'https://channels.weixin.qq.com.example.org/platform/post/video-123' })).status, 400);
  assert.equal((await update({ ...draft, videoUrl: 'https://www.bilibili.com/video/BV1abcdefghJ/' })).status, 400);
  assert.equal((await update({ ...draft, articles: [{ title: '不支持的链接', url: 'https://mp.weixin.qq.com@example.org/s/test' }] })).status, 400);
  assert.deepEqual(getHomepageLinks(), initial);

  const published = (await (await update(draft)).json()).settings;
  assert.equal(published.revision, 1);
  assert.equal(published.articles[1].title, '新推送');
  assert.equal(published.videoUrl, draft.videoUrl);
  assert.deepEqual(getFestivalVideo('/media/festival-trailer.mp4'), {
    url: '/media/festival-trailer.mp4',
  });
  assert.equal(getFestivalVideo('//cdn.example.test/media/festival-trailer.mp4'), null);
  assert.equal(getFestivalVideo('/media/../festival-trailer.mp4'), null);
  assert.equal(getFestivalVideo('https://weixin.qq.com/sph/AbC123'), null);
  assert.equal(getFestivalVideo('https://b23.tv/AbC123'), null);
  assert.equal((await update(draft)).status, 409);
  assert.deepEqual(getHomepageLinks(), published);
  assert.equal((await update({ revision: 1, videoUrl: '', articles: [] })).status, 200);
  assert.deepEqual(getHomepageLinks(), { revision: 2, videoUrl: '', articles: [] });
  assert.equal(store.getPrograms().length, 5);
});

test('忽略已保存的旧版分享链接，允许直接换成站内 MP4 文件', () => {
  fixture(structuredClone(defaultData));
  const { getHomepageLinks, saveHomepageLinks } = require(path.join(compiled, 'lib/homepageLinks.js'));
  const previous = getHomepageLinks();
  getDatabase().prepare("INSERT INTO settings (key, value) VALUES ('homepage_links', ?)")
    .run(JSON.stringify({ ...previous, videoUrl: 'https://channels.weixin.qq.com/platform/post/video-123', revision: 8 }));
  const loaded = getHomepageLinks();
  assert.equal(loaded.videoUrl, '');
  assert.equal(loaded.revision, 8);
  const updated = saveHomepageLinks({
    ...loaded,
    videoUrl: '/media/festival-trailer.mp4',
  });
  assert.equal(updated.videoUrl, '/media/festival-trailer.mp4');
  assert.equal(updated.revision, 9);
});
