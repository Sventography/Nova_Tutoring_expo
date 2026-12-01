const express = require('express')
const bcrypt = require('bcryptjs')
const router = express.Router()
const users = []

router.post('/register', (_req, res) => {
  res.status(410).json({ error: 'Use the current Nova account service.' });
});
router.post('/login', async (req, res) => {
  const { email, password } = req.body
  const user = users.find(u => u.email === email)
  if (!user) return res.status(401).json({ error: 'Invalid credentials' })
  const ok = await bcrypt.compare(password, user.password)
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' })
  res.json({ ok: true })
})

module.exports = router
