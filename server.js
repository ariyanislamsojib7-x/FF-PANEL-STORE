require('dotenv').config();
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');

const app = express();
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '30kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: true }),
  secret: process.env.SESSION_SECRET || 'development-only-change-this-secret',
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7*24*60*60*1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));

const q = (sql, params=[]) => pool.query(sql, params);
const safeUser = u => ({ id:u.id, name:u.name, email:u.email, role:u.role });
function auth(req,res,next){ if(!req.session.user) return res.status(401).json({error:'Please sign in first.'}); next(); }
function admin(req,res,next){ if(!req.session.user || req.session.user.role!=='admin') return res.status(403).json({error:'Admin access required.'}); next(); }
function clean(v,max=500){ return String(v ?? '').trim().slice(0,max); }

async function init(){
  const schema=fs.readFileSync(path.join(__dirname,'db/schema.sql'),'utf8');
  await q(schema);
  if(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD){
    const email=clean(process.env.ADMIN_EMAIL,180).toLowerCase();
    const existing=await q('SELECT id FROM users WHERE email=$1',[email]);
    if(!existing.rowCount){
      const hash=await bcrypt.hash(process.env.ADMIN_PASSWORD,12);
      await q("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'admin')",
        ['Store Admin',email,hash]);
      console.log('Initial admin account created from environment variables.');
    }
  }
  const count=await q('SELECT COUNT(*)::int AS n FROM products');
  if(count.rows[0].n===0){
    await q(`INSERT INTO products(name,category,description,price,old_price,badge,icon) VALUES
      ('Premium Design Pack','Design Assets','Editable templates and creative resources.',199,299,'POPULAR','🎨'),
      ('Productivity Toolkit','Software','A curated set of productivity resources.',149,NULL,'NEW','⚡'),
      ('Creator Starter Bundle','Digital Bundle','Starter resources for content creators.',299,399,'SAVE 25%','🚀'),
      ('Gaming Gift Card','Game Credits','Digital gift card. Availability confirmed after order.',500,NULL,NULL,'🎮'),
      ('Pro Subscription','Subscriptions','One-month digital subscription plan.',399,NULL,'FEATURED','✦')`);
  }
}

app.get('/api/health',(req,res)=>res.json({ok:true,store:'Ariyan Panel Store'}));
app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));
app.post('/api/register',async(req,res)=>{
  try{
    const name=clean(req.body.name,80), email=clean(req.body.email,180).toLowerCase(), password=String(req.body.password||'');
    if(name.length<2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length<8) return res.status(400).json({error:'Enter a name, valid email and password with at least 8 characters.'});
    const hash=await bcrypt.hash(password,12);
    const r=await q("INSERT INTO users(name,email,password_hash) VALUES($1,$2,$3) RETURNING id,name,email,role",[name,email,hash]);
    req.session.user=safeUser(r.rows[0]); res.status(201).json({user:req.session.user});
  }catch(e){ if(e.code==='23505') return res.status(409).json({error:'That email is already registered.'}); console.error(e); res.status(500).json({error:'Could not create account.'}); }
});
app.post('/api/login',async(req,res)=>{
  try{
    const email=clean(req.body.email,180).toLowerCase(), password=String(req.body.password||'');
    const r=await q('SELECT * FROM users WHERE email=$1',[email]); const u=r.rows[0];
    if(!u || !(await bcrypt.compare(password,u.password_hash))) return res.status(401).json({error:'Email or password is incorrect.'});
    req.session.regenerate(err=>{ if(err) return res.status(500).json({error:'Could not start session.'}); req.session.user=safeUser(u); res.json({user:req.session.user}); });
  }catch(e){ console.error(e); res.status(500).json({error:'Login failed.'}); }
});
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));

app.get('/api/products',async(req,res)=>{
  const r=await q('SELECT id,name,category,description,price,old_price,badge,icon FROM products WHERE active=TRUE ORDER BY created_at DESC');
  res.json({products:r.rows});
});
app.get('/api/orders',auth,async(req,res)=>{
  const r=await q(`SELECT o.id,o.amount,o.status,o.created_at,p.name AS product_name
    FROM orders o JOIN products p ON p.id=o.product_id WHERE o.user_id=$1 ORDER BY o.created_at DESC`,[req.session.user.id]);
  res.json({orders:r.rows});
});
app.post('/api/orders',auth,async(req,res)=>{
  const id=Number(req.body.productId), note=clean(req.body.note,500);
  if(!Number.isInteger(id)||id<1) return res.status(400).json({error:'Choose a valid product.'});
  const r=await q('SELECT id,price FROM products WHERE id=$1 AND active=TRUE',[id]);
  if(!r.rowCount) return res.status(404).json({error:'Product not found.'});
  const order=await q("INSERT INTO orders(user_id,product_id,amount,customer_note) VALUES($1,$2,$3,$4) RETURNING id,status,amount,created_at",
    [req.session.user.id,id,r.rows[0].price,note]);
  res.status(201).json({order:order.rows[0],message:'Order request submitted. The store team will review it.'});
});
app.post('/api/reviews',auth,async(req,res)=>{
  const rating=Number(req.body.rating), message=clean(req.body.message,700);
  if(!Number.isInteger(rating)||rating<1||rating>5||message.length<4) return res.status(400).json({error:'Enter a rating and a short review.'});
  await q('INSERT INTO reviews(user_id,rating,message) VALUES($1,$2,$3)',[req.session.user.id,rating,message]);
  res.status(201).json({message:'Thanks! Your review will appear after moderation.'});
});
app.get('/api/public/reviews',async(req,res)=>{
  const r=await q(`SELECT u.name,r.rating,r.message,r.created_at FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.approved=TRUE ORDER BY r.created_at DESC LIMIT 12`);
  res.json({reviews:r.rows});
});
app.get('/api/public/stats',async(req,res)=>{
  const [p,o]=await Promise.all([q('SELECT COUNT(*)::int n FROM products WHERE active=TRUE'),q("SELECT COUNT(*)::int n FROM orders WHERE status='completed'")]);
  res.json({products:p.rows[0].n,completedOrders:o.rows[0].n});
});

app.get('/api/admin/summary',admin,async(req,res)=>{
  const [users,products,orders,pending,reviews]=await Promise.all([
    q('SELECT COUNT(*)::int n FROM users WHERE role=$1',['customer']),
    q('SELECT COUNT(*)::int n FROM products'),
    q('SELECT COUNT(*)::int n FROM orders'),
    q("SELECT COUNT(*)::int n FROM orders WHERE status='pending'"),
    q('SELECT COUNT(*)::int n FROM reviews WHERE approved=FALSE')
  ]);
  res.json({customers:users.rows[0].n,products:products.rows[0].n,orders:orders.rows[0].n,pending:pending.rows[0].n,unreviewed:reviews.rows[0].n});
});
app.get('/api/admin/products',admin,async(req,res)=>{const r=await q('SELECT * FROM products ORDER BY id DESC');res.json({products:r.rows});});
app.post('/api/admin/products',admin,async(req,res)=>{
  const b=req.body, name=clean(b.name,140), category=clean(b.category,80)||'Digital', description=clean(b.description,1500), price=Number(b.price), old=b.oldPrice===''||b.oldPrice==null?null:Number(b.oldPrice);
  if(!name||!Number.isFinite(price)||price<0|| (old!==null&&(!Number.isFinite(old)||old<0))) return res.status(400).json({error:'Check product name and price.'});
  const r=await q(`INSERT INTO products(name,category,description,price,old_price,badge,icon,active)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [name,category,description,price,old,clean(b.badge,40)||null,clean(b.icon,12)||'✦',b.active!==false]);
  res.status(201).json({product:r.rows[0]});
});
app.put('/api/admin/products/:id',admin,async(req,res)=>{
  const b=req.body, name=clean(b.name,140), price=Number(b.price);
  if(!name||!Number.isFinite(price)||price<0) return res.status(400).json({error:'Check product name and price.'});
  const old=b.oldPrice===''||b.oldPrice==null?null:Number(b.oldPrice);
  const r=await q(`UPDATE products SET name=$1,category=$2,description=$3,price=$4,old_price=$5,badge=$6,icon=$7,active=$8 WHERE id=$9 RETURNING *`,
    [name,clean(b.category,80)||'Digital',clean(b.description,1500),price,old,clean(b.badge,40)||null,clean(b.icon,12)||'✦',b.active!==false,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Product not found.'});res.json({product:r.rows[0]});
});
app.delete('/api/admin/products/:id',admin,async(req,res)=>{
  const r=await q('UPDATE products SET active=FALSE WHERE id=$1 RETURNING id',[req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Product not found.'});res.json({ok:true});
});
app.get('/api/admin/orders',admin,async(req,res)=>{
  const r=await q(`SELECT o.id,o.amount,o.status,o.customer_note,o.created_at,u.name AS customer,u.email,p.name AS product
    FROM orders o JOIN users u ON u.id=o.user_id JOIN products p ON p.id=o.product_id ORDER BY o.created_at DESC LIMIT 200`);
  res.json({orders:r.rows});
});
app.patch('/api/admin/orders/:id',admin,async(req,res)=>{
  const status=clean(req.body.status,24);
  if(!['pending','processing','completed','cancelled'].includes(status))return res.status(400).json({error:'Invalid order status.'});
  const r=await q('UPDATE orders SET status=$1 WHERE id=$2 RETURNING id,status',[status,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Order not found.'});res.json({order:r.rows[0]});
});
app.get('/api/admin/reviews',admin,async(req,res)=>{
  const r=await q(`SELECT r.id,r.rating,r.message,r.approved,r.created_at,u.name,u.email FROM reviews r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC`);
  res.json({reviews:r.rows});
});
app.patch('/api/admin/reviews/:id',admin,async(req,res)=>{
  const r=await q('UPDATE reviews SET approved=$1 WHERE id=$2 RETURNING id,approved',[!!req.body.approved,req.params.id]);
  if(!r.rowCount)return res.status(404).json({error:'Review not found.'});res.json({review:r.rows[0]});
});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
init().then(()=>app.listen(PORT,()=>console.log(`Ariyan Panel Store running on ${PORT}`))).catch(e=>{console.error('Startup failed:',e);process.exit(1);});
