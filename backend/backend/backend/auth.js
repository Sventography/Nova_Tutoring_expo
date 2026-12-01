const express=require('express')
const bcrypt=require('bcryptjs')
const jwt=require('jsonwebtoken')
const {read,write}=require('./storage')
const router=express.Router()
function issue(email){return jwt.sign({email},process.env.JWT_SECRET,{expiresIn:'7d'})}
router.post('/register', (_req, res) => {
  res.status(410).json({ error: 'Use the current Nova account service.' });
});
router.post('/login',async(req,res)=>{const{email,password}=req.body;const users=read();const u=users.find(x=>x.email===email);if(!u)return res.status(401).json({error:'bad'});const ok=await bcrypt.compare(password,u.password);if(!ok)return res.status(401).json({error:'bad'});return res.json({ok:true,token:issue(email)})})
router.post(['/request-reset', '/verify-reset', '/reset'], (_req, res) => {
  res.status(410).json({ error: 'Use the current Nova account service.' });
});
module.exports = router;
