/* LOCAL STUB of the database contract that the admin is writing (NOT the real SQL, never to be applied): app_whoami returning the four roles, admin_create_member,
   admin_set_member and admin_reset_password, with the errors 'not allowed', 'email already exists', 'bad role' and a refusal to demote or deactivate yourself.
   Test code only. Used by roles/run.js and auth/run.js. All emails, names and passwords are obviously fake. */
const { SB } = require('../save-safety/harness');
const clone = o => JSON.parse(JSON.stringify(o));
const EMAIL = { admin: 'admin.example@example.invalid', member: 'member.example@example.invalid', finance: 'finance.example@example.invalid', technical: 'technical.example@example.invalid' };
function addRoleUsers(m){
  m.users[EMAIL.finance] = { pw: 'fake-finance-pass-0005', id: 'u-finance', name: 'Test Finance', role: 'finance', active: true };
  m.users[EMAIL.technical] = { pw: 'fake-technical-pass-0006', id: 'u-technical', name: 'Test Technical', role: 'technical', active: true };
  m.adminCalls = []; m.tempN = 0; m.objectForm = false;
}
async function installStub(page, m){
  m.adminCalls = m.adminCalls || []; m.tempN = m.tempN || 0;
  await page.route(SB + '/rest/v1/rpc/admin_*', async route => {
    const req = route.request(), CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    if(req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const send = (status, body) => route.fulfill({ status, headers: Object.assign({ 'content-type': 'application/json' }, CORS), body: JSON.stringify(body) });
    const fn = new URL(req.url()).pathname.split('/').pop(), body = req.postData() ? JSON.parse(req.postData()) : {};
    const bearer = (req.headers()['authorization'] || '').replace(/^Bearer\s+/i, ''), who = m.valid.has(bearer) ? m.userById(m.valid.get(bearer)) : null;
    m.adminCalls.push({ fn, by: who ? who.role : 'nobody', body: clone(body) });
    if(!who || who.role !== 'admin' || !who.active) return send(400, { message: 'not allowed' });
    const ROLES = ['admin', 'member', 'finance', 'technical'];
    if(fn === 'admin_create_member'){
      if(!ROLES.includes(body.p_role)) return send(400, { message: 'bad role' });
      const email = String(body.p_email || '').toLowerCase(); if(m.users[email]) return send(400, { message: 'email already exists' });
      const temp = 'fake-temp-pass-' + String(++m.tempN).padStart(4, '0'), id = 'u-new-' + m.tempN;
      m.users[email] = { pw: temp, id, name: body.p_display_name, role: body.p_role, active: true };
      return send(200, m.objectForm ? { user_id: id, email, temp_password: temp } : [{ user_id: id, email, temp_password: temp }]);
    }
    if(fn === 'admin_set_member'){
      const e = Object.keys(m.users).find(k => m.users[k].id === body.p_user_id); if(!e) return send(400, { message: 'not allowed' });
      if(body.p_user_id === who.id && (body.p_role !== 'admin' || body.p_active === false)) return send(400, { message: 'you cannot demote or deactivate yourself' });
      if(!ROLES.includes(body.p_role)) return send(400, { message: 'bad role' });
      Object.assign(m.users[e], { role: body.p_role, active: !!body.p_active, name: body.p_display_name }); return send(200, 'ok');
    }
    if(fn === 'admin_reset_password'){
      const e = Object.keys(m.users).find(k => m.users[k].id === body.p_user_id); if(!e) return send(400, { message: 'not allowed' });
      const temp = 'fake-temp-pass-' + String(++m.tempN).padStart(4, '0'); m.users[e].pw = temp; return send(200, m.objectForm ? { temp_password: temp } : [{ temp_password: temp }]);
    }
    return send(404, { message: 'unknown function' });
  });
}

module.exports = { addRoleUsers, installStub, EMAIL };
