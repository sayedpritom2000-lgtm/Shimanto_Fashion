/**
 * Simanto Fashion V3 — Full-Stack Boutique Server
 * Zero external dependencies — run in VS Code Terminal: node server.js
 *
 * Strict Single-Admin Policy:
 * ONLY sayedjasimuddin.gmc@gmail.com has Admin privileges to customize
 * prices, names, images, store settings, and manage all orders.
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const IMAGES_DIR = path.join(ROOT_DIR, 'assets', 'images');

const ADMIN_EMAIL = 'sayedjasimuddin.gmc@gmail.com';
const DEFAULT_ADMIN_PASS = 'Admin@2026';

const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const STORE_CONFIG_FILE = path.join(DATA_DIR, 'store-config.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(IMAGES_DIR, { recursive: true });

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isAdminEmail(email) {
  return normalizeEmail(email) === ADMIN_EMAIL;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function readJSON(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(fallback, null, 2), 'utf-8');
      return fallback;
    }
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch {
    return fallback;
  }
}

function writeJSON(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

// Seed default Admin user strictly for sayedjasimuddin.gmc@gmail.com
function ensureAdminAccount() {
  const users = readJSON(USERS_FILE, []);
  const exists = users.find(u => isAdminEmail(u.email));
  if (!exists) {
    users.push({
      id: 'USR-ADMIN',
      name: 'Sayed Jasim Uddin (Admin)',
      email: ADMIN_EMAIL,
      passwordHash: hashPassword(DEFAULT_ADMIN_PASS),
      role: 'admin',
      provider: 'email',
      createdAt: new Date().toISOString()
    });
    writeJSON(USERS_FILE, users);
  }
}
ensureAdminAccount();

function createSession(user) {
  const sessions = readJSON(SESSIONS_FILE, {});
  const token = crypto.randomBytes(32).toString('hex');
  const role = isAdminEmail(user.email) ? 'admin' : 'customer';
  sessions[token] = {
    email: normalizeEmail(user.email),
    name: user.name || user.email.split('@')[0],
    role,
    provider: user.provider || 'email',
    createdAt: new Date().toISOString()
  };
  writeJSON(SESSIONS_FILE, sessions);
  return { token, user: sessions[token] };
}

function getSessionFromReq(req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) return null;
  const sessions = readJSON(SESSIONS_FILE, {});
  const sess = sessions[token];
  if (!sess) return null;
  // Double-enforce strict single admin policy on every request
  sess.role = isAdminEmail(sess.email) ? 'admin' : 'customer';
  return { token, user: sess };
}

function decodeGoogleJwt(credential) {
  try {
    const parts = String(credential || '').split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (!payload || !payload.email) return null;
    return {
      email: normalizeEmail(payload.email),
      name: payload.name || payload.email.split('@')[0],
      picture: payload.picture || ''
    };
  } catch {
    return null;
  }
}

function fetchGoogleUserInfo(accessToken) {
  return new Promise(resolve => {
    if (!accessToken) return resolve(null);
    const req = https.get(
      'https://www.googleapis.com/oauth2/v3/userinfo',
      { headers: { Authorization: `Bearer ${accessToken}` } },
      res => {
        let body = '';
        res.on('data', chunk => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode !== 200) {
            console.error('[GOOGLE AUTH] UserInfo HTTP status:', res.statusCode, body);
            return resolve(null);
          }
          try {
            const payload = JSON.parse(body);
            if (!payload || !payload.email || payload.email_verified === false) return resolve(null);
            resolve({
              email: normalizeEmail(payload.email),
              name: payload.name || payload.email.split('@')[0],
              picture: payload.picture || ''
            });
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on('error', () => resolve(null));
    req.setTimeout(8000, () => {
      req.destroy();
      resolve(null);
    });
  });
}

function sendJSON(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  });
  res.end(JSON.stringify(payload, null, 2));
}

function parseBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let body = '';
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        req.socket.destroy();
        return reject(new Error('Payload too large'));
      }
      body += chunk.toString('utf8');
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function resolveStaticFile(urlPath) {
  const clean = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[\/\\])+/, '');
  const exact = path.join(ROOT_DIR, clean);
  if (fs.existsSync(exact) && fs.statSync(exact).isFile()) return exact;
  const flat = path.join(ROOT_DIR, path.basename(clean));
  if (fs.existsSync(flat) && fs.statSync(flat).isFile()) return flat;
  return null;
}

const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent(req.url.split('?')[0]);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    });
    return res.end();
  }

  try {
    /* -------------------- HEALTH -------------------- */
    if (urlPath === '/api/health' && req.method === 'GET') {
      return sendJSON(res, 200, {
        status: 'ok',
        store: 'Simanto Fashion V3',
        adminEmail: ADMIN_EMAIL,
        timestamp: new Date().toISOString()
      });
    }

    /* -------------------- PUBLIC STORE CONFIG -------------------- */
    if (urlPath === '/api/store' && req.method === 'GET') {
      const saved = readJSON(STORE_CONFIG_FILE, null);
      return sendJSON(res, 200, { hasCustomConfig: Boolean(saved), config: saved });
    }

    /* -------------------- AUTH: REGISTER -------------------- */
    if (urlPath === '/api/auth/register' && req.method === 'POST') {
      const data = await parseBody(req);
      const email = normalizeEmail(data.email);
      const password = String(data.password || '');
      const name = String(data.name || '').trim() || email.split('@')[0];

      if (!email || !email.includes('@') || password.length < 6) {
        return sendJSON(res, 400, { success: false, message: 'Valid email and password (min 6 chars) required.' });
      }
      if (isAdminEmail(email)) {
        return sendJSON(res, 403, { success: false, message: 'This email is reserved for the Store Admin. Please Sign In instead.' });
      }

      const users = readJSON(USERS_FILE, []);
      if (users.find(u => normalizeEmail(u.email) === email)) {
        return sendJSON(res, 409, { success: false, message: 'Account already exists. Please Sign In.' });
      }

      const newUser = {
        id: 'USR-' + Date.now().toString(36).toUpperCase(),
        name,
        email,
        passwordHash: hashPassword(password),
        role: 'customer',
        provider: 'email',
        createdAt: new Date().toISOString()
      };
      users.push(newUser);
      writeJSON(USERS_FILE, users);

      const session = createSession(newUser);
      return sendJSON(res, 201, { success: true, ...session });
    }

    /* -------------------- AUTH: EMAIL LOGIN -------------------- */
    if (urlPath === '/api/auth/login' && req.method === 'POST') {
      const data = await parseBody(req);
      const email = normalizeEmail(data.email);
      const password = String(data.password || '');

      const users = readJSON(USERS_FILE, []);
      const user = users.find(u => normalizeEmail(u.email) === email);

      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJSON(res, 401, { success: false, message: 'Invalid email or password.' });
      }

      const session = createSession(user);
      return sendJSON(res, 200, { success: true, ...session });
    }

    /* -------------------- AUTH: GOOGLE LOGIN -------------------- */
    if (urlPath === '/api/auth/google' && req.method === 'POST') {
      const data = await parseBody(req);
      let email = '';
      let name = '';

      if (data.accessToken) {
        // Real Google OAuth2 Access Token verified directly with Google UserInfo API
        const gUser = await fetchGoogleUserInfo(data.accessToken);
        if (!gUser) {
          return sendJSON(res, 401, { success: false, message: 'Could not verify Google account. Please try again.' });
        }
        email = gUser.email;
        name = gUser.name;
      } else if (data.credential) {
        // Real Google Identity Services JWT
        const gUser = decodeGoogleJwt(data.credential);
        if (!gUser) return sendJSON(res, 400, { success: false, message: 'Invalid Google credential.' });
        email = gUser.email;
        name = gUser.name;
      } else {
        // Local / Quick Google Sign-In flow (when Google Client ID not configured yet)
        email = normalizeEmail(data.email);
        name = String(data.name || '').trim() || email.split('@')[0];
        if (!email || !email.includes('@')) {
          return sendJSON(res, 400, { success: false, message: 'Please enter a valid Google email address.' });
        }
        // SECURITY: If logging into the Admin email without a verified Google OAuth JWT, require the Admin Password!
        if (isAdminEmail(email)) {
          const users = readJSON(USERS_FILE, []);
          const adminUser = users.find(u => isAdminEmail(u.email));
          if (!data.adminPassword || !adminUser || !verifyPassword(data.adminPassword, adminUser.passwordHash)) {
            return sendJSON(res, 401, {
              success: false,
              requiresAdminPassword: true,
              message: 'Admin Google login requires your Admin Password for security.'
            });
          }
        }
      }

      const users = readJSON(USERS_FILE, []);
      let user = users.find(u => normalizeEmail(u.email) === email);
      if (!user) {
        user = {
          id: 'USR-' + Date.now().toString(36).toUpperCase(),
          name,
          email,
          passwordHash: '',
          role: isAdminEmail(email) ? 'admin' : 'customer',
          provider: 'google',
          createdAt: new Date().toISOString()
        };
        users.push(user);
        writeJSON(USERS_FILE, users);
      }

      const session = createSession({ ...user, name: user.name || name, provider: 'google' });
      return sendJSON(res, 200, { success: true, ...session });
    }

    /* -------------------- AUTH: ME & LOGOUT -------------------- */
    if (urlPath === '/api/auth/me' && req.method === 'GET') {
      const sess = getSessionFromReq(req);
      if (!sess) return sendJSON(res, 401, { authenticated: false });
      return sendJSON(res, 200, { authenticated: true, user: sess.user });
    }

    if (urlPath === '/api/auth/logout' && req.method === 'POST') {
      const sess = getSessionFromReq(req);
      if (sess) {
        const sessions = readJSON(SESSIONS_FILE, {});
        delete sessions[sess.token];
        writeJSON(SESSIONS_FILE, sessions);
      }
      return sendJSON(res, 200, { success: true });
    }

    /* -------------------- AUTH: CHANGE ADMIN PASSWORD -------------------- */
    if (urlPath === '/api/auth/change-password' && req.method === 'POST') {
      const sess = getSessionFromReq(req);
      if (!sess || sess.user.role !== 'admin') {
        return sendJSON(res, 403, { success: false, message: 'Admin access required.' });
      }
      const data = await parseBody(req);
      const currentPassword = String(data.currentPassword || '');
      const newPassword = String(data.newPassword || '');
      if (newPassword.length < 6) {
        return sendJSON(res, 400, { success: false, message: 'New password must be at least 6 characters.' });
      }
      const users = readJSON(USERS_FILE, []);
      const adminUser = users.find(u => isAdminEmail(u.email));
      if (!adminUser || !verifyPassword(currentPassword, adminUser.passwordHash)) {
        return sendJSON(res, 401, { success: false, message: 'Current password is incorrect.' });
      }
      adminUser.passwordHash = hashPassword(newPassword);
      writeJSON(USERS_FILE, users);
      return sendJSON(res, 200, { success: true, message: 'Admin password updated successfully.' });
    }

    /* -------------------- ADMIN: SAVE STORE & DRESSES -------------------- */
    if (urlPath === '/api/admin/store' && req.method === 'PUT') {
      const sess = getSessionFromReq(req);
      if (!sess || sess.user.role !== 'admin') {
        return sendJSON(res, 403, { success: false, message: 'Forbidden: Only sayedjasimuddin.gmc@gmail.com can customize this store.' });
      }
      const data = await parseBody(req);
      if (!data.store || !Array.isArray(data.dresses)) {
        return sendJSON(res, 400, { success: false, message: 'Invalid store payload.' });
      }
      writeJSON(STORE_CONFIG_FILE, {
        store: data.store,
        dresses: data.dresses,
        updatedAt: new Date().toISOString(),
        updatedBy: sess.user.email
      });
      return sendJSON(res, 200, { success: true, message: 'Store catalog & settings saved!' });
    }

    /* -------------------- ADMIN: UPLOAD DRESS IMAGE -------------------- */
    if (urlPath === '/api/admin/upload-image' && req.method === 'POST') {
      const sess = getSessionFromReq(req);
      if (!sess || sess.user.role !== 'admin') {
        return sendJSON(res, 403, { success: false, message: 'Forbidden: Admin access required.' });
      }
      const data = await parseBody(req, 12 * 1024 * 1024);
      const dataUrl = String(data.dataUrl || '');
      const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!match) {
        return sendJSON(res, 400, { success: false, message: 'Invalid image format. Use JPG, PNG, or WEBP.' });
      }
      const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
      const buf = Buffer.from(match[2], 'base64');
      const fileName = `dress-custom-${Date.now()}.${ext}`;
      fs.writeFileSync(path.join(IMAGES_DIR, fileName), buf);
      return sendJSON(res, 201, { success: true, url: `assets/images/${fileName}` });
    }

    /* -------------------- ORDERS: PLACE NEW ORDER -------------------- */
    if (urlPath === '/api/orders' && req.method === 'POST') {
      const data = await parseBody(req);
      if (!data.name || !data.phone || !data.address) {
        return sendJSON(res, 400, { success: false, message: 'Name, phone, and address are required.' });
      }
      const sess = getSessionFromReq(req);
      const order = {
        id: 'SF-' + Date.now().toString(36).toUpperCase(),
        name: String(data.name).trim(),
        phone: String(data.phone).trim(),
        email: normalizeEmail(data.email || (sess ? sess.user.email : '')),
        userEmail: sess ? sess.user.email : normalizeEmail(data.email || ''),
        address: String(data.address).trim(),
        deliveryZone: String(data.deliveryZone || 'Inside Dhaka').trim(),
        deliveryFee: Number(data.deliveryFee || 0),
        subtotal: Number(data.subtotal || 0),
        total: Number(data.total || 0),
        items: Array.isArray(data.items) ? data.items : [],
        note: String(data.note || '').trim(),
        status: 'Pending',
        createdAt: new Date().toISOString()
      };
      const orders = readJSON(ORDERS_FILE, []);
      orders.unshift(order);
      writeJSON(ORDERS_FILE, orders);
      console.log(`[NEW ORDER] ${order.id} | ${order.name} (${order.phone}) | Total: BDT ${order.total}`);
      return sendJSON(res, 201, { success: true, order });
    }

    /* -------------------- ORDERS: CUSTOMER OWN ORDERS -------------------- */
    if (urlPath === '/api/orders/my' && req.method === 'GET') {
      const sess = getSessionFromReq(req);
      if (!sess) return sendJSON(res, 401, { success: false, message: 'Login required.' });
      const orders = readJSON(ORDERS_FILE, []).filter(
        o => normalizeEmail(o.userEmail) === sess.user.email || normalizeEmail(o.email) === sess.user.email
      );
      return sendJSON(res, 200, { count: orders.length, orders });
    }

    /* -------------------- ORDERS: ADMIN ALL ORDERS & STATUS UPDATE -------------------- */
    if (urlPath === '/api/admin/orders' && req.method === 'GET') {
      const sess = getSessionFromReq(req);
      if (!sess || sess.user.role !== 'admin') {
        return sendJSON(res, 403, { success: false, message: 'Forbidden: Admin access required.' });
      }
      const orders = readJSON(ORDERS_FILE, []);
      return sendJSON(res, 200, { count: orders.length, orders });
    }

    if (urlPath.startsWith('/api/admin/orders/') && req.method === 'PATCH') {
      const sess = getSessionFromReq(req);
      if (!sess || sess.user.role !== 'admin') {
        return sendJSON(res, 403, { success: false, message: 'Forbidden: Admin access required.' });
      }
      const orderId = urlPath.replace('/api/admin/orders/', '').trim();
      const data = await parseBody(req);
      const orders = readJSON(ORDERS_FILE, []);
      const target = orders.find(o => o.id === orderId);
      if (!target) return sendJSON(res, 404, { success: false, message: 'Order not found.' });
      if (data.status) target.status = String(data.status).trim();
      writeJSON(ORDERS_FILE, orders);
      return sendJSON(res, 200, { success: true, order: target });
    }

    /* -------------------- STATIC FILE SERVING -------------------- */
    let filePath = resolveStaticFile(urlPath);
    const reqExt = path.extname(urlPath).toLowerCase();
    if (!filePath) {
      if (reqExt && reqExt !== '.html') {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        return res.end('Not found');
      }
      filePath = path.join(ROOT_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        return res.end('Server Error');
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store, no-cache, must-revalidate'
      });
      res.end(content);
    });
  } catch (err) {
    console.error('[SERVER ERROR]', err.message);
    return sendJSON(res, 500, { success: false, message: err.message || 'Server error' });
  }
});

server.listen(PORT, () => {
  console.log('\n╔══════════════════════════════════════════════════════════════╗');
  console.log('║  SIMANTO FASHION V3     — Luxury Boutique + Admin Platform  ║');
  console.log(`║  Local URL   : http://localhost:${PORT}                         ║`);
  console.log(`║  Admin Email : ${ADMIN_EMAIL}                 ║`);
  console.log(`║  Default Pass: ${DEFAULT_ADMIN_PASS} (Change inside Admin Panel)     ║`);
  console.log('╚══════════════════════════════════════════════════════════════╝\n');
});
