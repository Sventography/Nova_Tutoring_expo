const express=require('express')
const bcrypt=require('bcryptjs')
const jwt=require('jsonwebtoken')
const rateLimit=require('express-rate-limit')
const {readUsers,writeUsers,readBlacklist,writeBlacklist}=require('./storage')
const router=express.Router()
const limiter=rateLimit({windowMs:15*60*1000,max:200,standardHeaders:true,legacyHeaders:false})
router.use(limiter)
function token(email){return jwt.sign({email},process.env.JWT_SECRET,{expiresIn:'7d'})}
function auth(req,res,next){
  const h=req.headers.authorization||''
  const t=h.startsWith('Bearer ')?h.slice(7):null
  if(!t)return res.status(401).json({error:'unauth'})
  try{
    const bl=readBlacklist().filter(x=>x.exp>Date.now())
    writeBlacklist(bl)
    if(bl.find(x=>x.t===t))return res.status(401).json({error:'revoked'})
    req.user=jwt.verify(t,process.env.JWT_SECRET)
    req.token=t
    return next()
  }catch(e){return res.status(401).json({error:'unauth'})}
}
router.post('/register', (_req, res) => {
  res.status(410).json({ error: 'Use the current Nova account service.' });
});
router.post('/login',async(req,res)=>{
  const {email,password}=req.body
  const u=readUsers().find(x=>x.email===email)
  if(!u)return res.status(401).json({error:'bad'})
  const ok=await bcrypt.compare(password,u.password)
  if(!ok)return res.status(401).json({error:'bad'})
  return res.json({ok:true,token:token(email)})
})
router.post('/logout',auth,(req,res)=>{
  const exp=Date.now()+7*24*60*60*1000
  const bl=readBlacklist();bl.push({t:req.token,exp});writeBlacklist(bl)
  return res.json({ok:true})
})
router.get('/me',auth,(req,res)=>{
  const u=readUsers().find(x=>x.email===req.user.email)
  if(!u)return res.status(404).json({error:'nf'})
  return res.json({email:u.email})
})
router.post(['/request-reset', '/verify-reset', '/reset'], (_req, res) => {
  res.status(410).json({ error: 'Use the current Nova account service.' });
});
module.exports = router;
