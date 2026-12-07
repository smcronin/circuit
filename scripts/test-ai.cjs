const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const ts = require('typescript');
const { PGlite } = require('@electric-sql/pglite');
const root = path.resolve(__dirname, '..');
const profileId = 'synthetic-circuit-owner';
const owner = createHash('sha256').update(profileId).digest('hex');
const syntheticKey = ['sk','or','v1','s'.repeat(64)].join('-');

function runtime(sql, fetcher, env = {}) {
  const cache = new Map();
  const logs = [];
  function load(file) {
    const absolute = path.resolve(root, file.endsWith('.ts') ? file : file + '.ts');
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const mod = { exports: {} };
    cache.set(absolute, mod);
    const localRequire = name => {
      if (name === '@neondatabase/serverless') return { neon: () => sql };
      if (name === 'react-native') return { Platform: { OS: 'web' } };
      if (name === '@/stores/useUserStore') return { useUserStore: { getState: () => ({ profile: { id: profileId } }) } };
      if (name.startsWith('@/')) return load('src/' + name.slice(2));
      if (name.startsWith('.')) return load(path.resolve(path.dirname(absolute), name));
      return require(name);
    };
    const source = ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    new Function('module','exports','require','fetch','process','console',source)(
      mod, mod.exports, localRequire, fetcher,
      { env: { DATABASE_URL: 'synthetic-database-only', VERCEL_ENV: 'production', OPENROUTER_API_KEY: syntheticKey, ...env } },
      { log: (...args) => logs.push(args), error: (...args) => logs.push(args) });
    return mod.exports;
  }
  return { load, logs };
}

async function main() {
  const db = new PGlite();
  try {
    await db.exec(`CREATE TABLE circuit_app_state(singleton boolean primary key,profile jsonb);
      CREATE TABLE circuit_weight_devices(fingerprint text primary key,owner_hash text);`);
    await db.query('INSERT INTO circuit_app_state VALUES (true,$1)', [JSON.stringify({ id: profileId })]);
    await db.exec(fs.readFileSync(path.join(root,'db/ai.sql'),'utf8'));
    function sql(parts,...params) {
      const query = parts.reduce((out,part,index) => out + (index ? '$'+index : '') + part,'');
      const execute = async client => (await client.query(query,params)).rows;
      return { execute, then(resolve,reject) { return execute(db).then(resolve,reject); } };
    }
    sql.transaction = queries => db.transaction(async tx => {
      const rows = [];
      for (const query of queries) rows.push(await query.execute(tx));
      return rows;
    });
    let calls = [], mode = 'success', keyOverrides = {};
    const fetcher = async (url, options) => {
      calls.push({ url, options });
      assert.equal(options.headers.Authorization, 'Bearer ' + syntheticKey);
      assert.equal(options.redirect, 'error');
      if (url.endsWith('/key')) return { ok: true, json: async () => ({ data: {
        limit: 5, limit_remaining: 5, limit_reset: null, is_management_key: false,
        expires_at: new Date(Date.now()+30*86400000).toISOString(), ...keyOverrides,
      } }) };
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      const input = JSON.parse(options.body);
      assert.equal(input.model, 'openai/gpt-5.6-luna');
      assert(input.max_tokens <= 4096);
      assert.deepEqual(input.provider.max_price, { prompt: 2, completion: 10 });
      if (mode === 'throw') throw new Error(syntheticKey);
      const content = mode === 'leak' ? syntheticKey : mode === 'invalid' ? '{' : '{"difficulty":"intermediate","estimatedCalories":80,"focusAreas":["strength"],"muscleGroupsTargeted":["core"]}';
      return { ok: mode !== 'error', json: async () => ({ choices: [{ message: { content } }], private: syntheticKey }) };
    };
    const app = runtime(sql,fetcher);
    const handler = app.load('api/ai.ts').default;
    const headers = { host:'circuit.example', origin:'https://circuit.example', 'content-type':'application/json' };
    async function post(body = {}, extra = {}, selectedHandler = handler) {
      let status = 200, response;
      const responseHeaders = {};
      await selectedHandler({ method:'POST', headers:{ ...headers,...extra }, body:{
        profileId,requestId:randomUUID(),operation:'metadata',prompt:'Twenty minutes of climbing',...body,
      } }, { setHeader:(key,value) => { responseHeaders[key]=value; },
        status(code) { status=code; return this; }, json(value) { response=value; } });
      assert(!JSON.stringify({ response,responseHeaders }).includes(syntheticKey));
      return { status,body:response,headers:responseHeaders };
    }
    const denied = await post();
    assert.equal(denied.status,401); assert.equal(calls.length,0);
    const cookie = denied.headers['Set-Cookie'].split(';')[0];
    assert.match(denied.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Strict/);
    await db.query('INSERT INTO circuit_weight_devices VALUES ($1,$2)',[denied.body.deviceCode,owner]);
    const approved = (body={},extra={},selected=handler) => post(body,{ cookie,...extra },selected);
    assert.equal((await approved({ profileId:'different-owner-profile' })).status,401);
    assert.equal((await approved({}, { cookie:cookie.split('=')[0]+'='+denied.body.deviceCode })).status,401);
    assert.equal((await approved({}, { origin:'https://outsider.example' })).status,403);
    assert.equal((await approved({}, { 'sec-fetch-site':'cross-site' })).status,403);
    assert.equal((await approved({}, { 'content-type':'text/plain' })).status,415);
    assert.equal((await approved({ model:'expensive/arbitrary' })).status,400);
    assert.equal((await approved({ operation:'chat' })).status,400);
    assert.equal((await approved({ prompt:'a'.repeat(50000) })).status,413);
    assert.equal(calls.length,0);
    for (const env of [{ OPENROUTER_API_KEY:'' },{ VERCEL_ENV:'preview' }]) {
      assert.equal((await approved({}, {}, runtime(sql,fetcher,env).load('api/ai.ts').default)).status,503);
    }
    assert.equal(calls.length,0);
    for (const invalid of [{ limit:null },{ limit:6 },{ limit_reset:'daily' },{ limit_reset:'weekly' },{ expires_at:null },
      { limit_reset:'monthly', expires_at:undefined },{ limit_reset:'monthly', expires_at:'invalid' },
      { expires_at:new Date(Date.now()-1).toISOString() },{ expires_at:new Date(Date.now()+91*86400000).toISOString() },
      { is_management_key:true },{ limit_remaining:0 }]) {
      keyOverrides=invalid;
      assert.equal((await approved()).status,503);
    }
    assert(calls.every(call=>call.url.endsWith('/key')));
    keyOverrides={limit_reset:'monthly',expires_at:null}; calls=[];
    const id = randomUUID();
    const first = await approved({ requestId:id });
    assert.equal(first.status,200);
    assert.equal(calls.filter(call=>!call.url.endsWith('/key')).length,1);
    assert.deepEqual((await approved({ requestId:id })).body,first.body);
    assert.equal((await approved({ requestId:id, prompt:'different' })).status,429);
    assert.equal(calls.filter(call=>!call.url.endsWith('/key')).length,1,'replays never spend twice');
    const clearDelay = () => db.exec("UPDATE circuit_ai_budget SET last_started_at=NULL");
    for (const failure of ['throw','leak','invalid','error']) {
      await clearDelay(); mode=failure;
      assert.equal((await approved()).status,502);
    }
    assert.equal(JSON.stringify(app.logs),'[]','no key-bearing errors reach logs');
    mode='success'; await clearDelay();
    const concurrent = await Promise.all([approved(),approved(),approved()]);
    assert.equal(concurrent.filter(result=>result.status===200).length,1);
    assert.equal(concurrent.filter(result=>result.status===429).length,2);
    await db.exec("UPDATE circuit_ai_budget SET last_started_at=NULL,lease_until=now()+interval '1 minute'");
    assert.equal((await approved()).body.error,'rate_limited','lease survives another server instance');
    await db.exec("UPDATE circuit_ai_budget SET lease_until=now()-interval '1 second'");
    assert.equal((await approved()).status,200,'a crashed server cannot hold the lease forever');
    await clearDelay();
    for (const operation of ['workout','summary']) {
      assert.equal((await approved({operation})).status,200);
      await clearDelay();
    }
    await db.exec('UPDATE circuit_ai_budget SET daily_requests=10,last_started_at=NULL');
    assert.equal((await approved()).body.error,'rate_limited');
    await db.exec("UPDATE circuit_ai_budget SET day=day-1,last_started_at=NULL");
    assert.equal((await approved()).status,200,'UTC day rolls over');
    await db.exec('UPDATE circuit_ai_budget SET reserved_micros=4999999,last_started_at=NULL');
    assert.equal((await approved()).body.error,'budget_exhausted');
    await db.exec(fs.readFileSync(path.join(root,'db/ai.sql'),'utf8'));
    assert.equal((await approved()).body.error,'budget_exhausted','migration preserves existing monthly spend');
    await db.exec("UPDATE circuit_ai_budget SET month=(month-interval '1 month')::date,day=day-1");
    assert.equal((await approved()).status,200,'the approved monthly allowance rolls over in UTC');
    const afterRollover=(await db.query('SELECT reserved_micros FROM circuit_ai_budget')).rows[0];
    assert(Number(afterRollover.reserved_micros)<200000,'only the new reservation is charged to the new month');
    assert.deepEqual((await approved({requestId:id})).body,first.body,'old request replay remains cached after rollover');
    const reserved = (await db.query('SELECT count(*) FROM circuit_ai_requests')).rows[0].count;
    assert(Number(reserved)>=6,'failures retain reservations');
    const clientCalls=[];
    const client=runtime(sql,async(url,options)=>{
      clientCalls.push({url,options}); return {ok:true,json:async()=>first.body};
    }).load('src/services/openrouter/request.ts');
    await client.requestAICompletion({operation:'metadata',prompt:'A short workout'});
    assert.equal(clientCalls[0].url,'/api/ai');
    assert.equal(clientCalls[0].options.credentials,'include');
    assert(!JSON.stringify(clientCalls).includes(syntheticKey));
    assert(!clientCalls[0].options.headers.Authorization);
    await db.query('DELETE FROM circuit_weight_devices WHERE fingerprint=$1',[denied.body.deviceCode]);
    const beforeRevoke=calls.length;
    assert.equal((await approved()).status,401);
    assert.equal(calls.length,beforeRevoke,'revoked devices cannot call the provider');
    await db.query('INSERT INTO circuit_weight_devices VALUES ($1,$2)',[denied.body.deviceCode,owner]);
    await db.exec('DROP TABLE circuit_ai_budget CASCADE');
    const before=calls.length;
    assert.equal((await approved()).status,503);
    assert.equal(calls.slice(before).filter(call=>!call.url.endsWith('/key')).length,0,'missing limiter fails closed');
    console.log('AI security passed: device auth, CSRF, size/model controls, provider cap/expiry, database limits, concurrency, replay, failure accounting, secret suppression and frontend transport.');
  } finally { await db.close(); }
}
main().catch(error=>{ console.error(error.stack?.replaceAll(syntheticKey,'[redacted]'));process.exitCode=1; });
