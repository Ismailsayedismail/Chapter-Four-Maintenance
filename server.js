import express from 'express';
import fs from 'fs';
import path from 'path';
import morgan from 'morgan';
import helmet from 'helmet';

const app = express();
const PORT = process.env.PORT || 3000;

const __dirnameResolved = path.resolve();
const dataDir = path.join(__dirnameResolved, 'data');
const dbPath = path.join(dataDir, 'codes.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(dbPath)) {
  fs.writeFileSync(dbPath, JSON.stringify({ codes: {} }, null, 2));
}

function readDb() {
  const raw = fs.readFileSync(dbPath, 'utf8');
  return JSON.parse(raw);
}

function writeDb(db) {
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf8');
}

// Security headers with relaxed CSP for our use of external CDNs and inline script
app.use(helmet({
  crossOriginEmbedderPolicy: false
}));
app.use(
  helmet.contentSecurityPolicy({
    useDefaults: true,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        'https://cdn.tailwindcss.com',
        'https://cdnjs.cloudflare.com',
        'https://unpkg.com'
      ],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:']
    }
  })
);
app.use(morgan('dev'));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));

// CORS headers (for same origin this shouldn't be needed, but for safety)
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

// Serve static site
app.use(express.static(__dirnameResolved));

// Check if device is already activated for a valid code
app.post('/api/check', (req, res) => {
  try {
    const { deviceId } = req.body || {};
    if (!deviceId) return res.status(400).json({ ok: false, error: 'MISSING_DEVICE_ID' });

    const db = readDb();
    // Find any code bound to this device that is active
    const codeEntry = Object.values(db.codes).find((entry) => entry.boundDeviceId === deviceId && entry.active === true);
    if (!codeEntry) return res.json({ ok: true, activated: false });

    return res.json({ ok: true, activated: true });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'SERVER_ERROR' });
  }
});

// Activate a code on a device (one device only)
app.post('/api/activate', (req, res) => {
  try {
    const { code, deviceId } = req.body || {};
    if (!code || !deviceId) return res.status(400).json({ ok: false, error: 'MISSING_PARAMS' });

    const db = readDb();
    const entry = db.codes[code];
    if (!entry) return res.status(404).json({ ok: false, error: 'INVALID_CODE' });

    // If code already bound, only allow same device
    if (entry.boundDeviceId && entry.boundDeviceId !== deviceId) {
      return res.status(403).json({ ok: false, error: 'CODE_ALREADY_USED' });
    }

    // Bind and activate
    entry.boundDeviceId = deviceId;
    entry.active = true;
    entry.activatedAt = new Date().toISOString();
    db.codes[code] = entry;
    writeDb(db);

    return res.json({ ok: true });
  } catch (e) {
    console.error('Activation error:', e);
    return res.status(500).json({ ok: false, error: 'SERVER_ERROR' });
  }
});

// Basic health
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`✅ Server listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log(`📁 Database: ${dbPath}`);
});


