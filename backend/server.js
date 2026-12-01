require('dotenv').config();
const express = require('express');
const cors = require('cors');
const argon2 = require('argon2');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const db = require('./db');

const app = express();
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET === 'dev-secret' ? null : process.env.JWT_SECRET;

function sign(user) {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

function auth(req, res, next) {
  if (!JWT_SECRET) return res.status(503).json({ error: 'Account service unavailable.' });
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'unauthorized' });
  }
}

app.post('/api/register', (_req, res) => {
  res.status(410).json({ error: 'Use the current Nova account service.' });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

app.post('/api/login', async (req, res) => {
  if (!JWT_SECRET) return res.status(503).json({ error: 'Account service unavailable.' });
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'invalid' });

  const { email, password } = parsed.data;
  const row = db.prepare('SELECT id,email,password_hash FROM users WHERE email = ?').get(email);
  if (!row) return res.status(401).json({ error: 'invalid_credentials' });

  const ok = await argon2.verify(row.password_hash, password);
  if (!ok) return res.status(401).json({ error: 'invalid_credentials' });

  res.json({ token: sign(row), user: { id: row.id, email: row.email } });
});

app.get('/api/me', auth, (req, res) => {
  const row = db.prepare('SELECT id,email,created_at FROM users WHERE id = ?').get(req.user.sub);
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json({ user: row });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log('auth api on :' + port));
