import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from './db.js';

export const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json());
const JWT_SECRET = process.env.JWT_SECRET || 'development-only-change-this-secret';

const registerSchema = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(150), password: z.string().min(8).max(100) });
const eventSchema = z.object({ event_code: z.string().trim().min(2).max(30), name: z.string().trim().min(2).max(120), venue: z.string().trim().min(2).max(160), category: z.string().trim().min(2).max(60), date_time: z.string().datetime({ offset: true }), ticket_price: z.number().finite().min(0), seats_available: z.number().int().min(0) });
const idParam = z.object({ id: z.coerce.number().int().positive() });
const asyncRoute = (fn) => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const validate = (schema, data) => { const result=schema.safeParse(data); if(!result.success) { const e=new Error(result.error.issues.map(x=>`${x.path.join('.')}: ${x.message}`).join('; ')); e.status=400; throw e; } return result.data; };

function auth(req,res,next) {
 const header=req.headers.authorization;
 if(!header?.startsWith('Bearer ')) return res.status(401).json({error:'Authentication required'});
 try { req.user=jwt.verify(header.slice(7),JWT_SECRET); next(); }
 catch { return res.status(401).json({error:'Invalid or expired token'}); }
}
const admin=(req,res,next)=> req.user?.role==='admin' ? next() : res.status(403).json({error:'Admin access required'});
const issueToken=(user)=>jwt.sign({id:user.id,email:user.email,role:user.role},JWT_SECRET,{expiresIn:'12h'});
const publicUser=(u)=>({id:u.id,name:u.name,email:u.email,role:u.role});

app.get('/api/health',(req,res)=>res.json({status:'ok'}));
app.post('/api/auth/register',asyncRoute(async(req,res)=>{
 const input=validate(registerSchema,req.body);
 const email=input.email.toLowerCase();
 if(db.prepare('SELECT id FROM users WHERE email=?').get(email)) return res.status(409).json({error:'Email is already registered'});
 const hash=await bcrypt.hash(input.password,12);
 const result=db.prepare('INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,?)').run(input.name,email,hash,'user');
 const user=db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(result.lastInsertRowid);
 res.status(201).json({user,token:issueToken(user)});
}));
app.post('/api/auth/login',asyncRoute(async(req,res)=>{
 const schema=z.object({email:z.string().email(),password:z.string().min(1)}); const input=validate(schema,req.body);
 const user=db.prepare('SELECT * FROM users WHERE email=?').get(input.email.toLowerCase());
 if(!user || !(await bcrypt.compare(input.password,user.password_hash))) return res.status(401).json({error:'Invalid email or password'});
 res.json({user:publicUser(user),token:issueToken(user)});
}));

app.get('/api/events',auth,(req,res)=>{
 const now=new Date().toISOString();
 const events=db.prepare('SELECT * FROM events WHERE date_time > ? ORDER BY date_time ASC').all(now);
 res.json(events);
});
app.get('/api/events/search',auth,(req,res)=>{
 const {q,name,venue,category,from,to,minPrice,maxPrice}=req.query;
 const clauses=['date_time > ?']; const params=[new Date().toISOString()];
 if(q){clauses.push('(name LIKE ? OR venue LIKE ? OR category LIKE ?)'); const v=`%${q}%`;params.push(v,v,v);}
 if(name){clauses.push('name LIKE ?');params.push(`%${name}%`);}
 if(venue){clauses.push('venue LIKE ?');params.push(`%${venue}%`);}
 if(category){clauses.push('LOWER(category)=LOWER(?)');params.push(category);}
 if(from){clauses.push('date_time >= ?');params.push(new Date(from).toISOString());}
 if(to){clauses.push('date_time <= ?');params.push(new Date(to).toISOString());}
 if(minPrice!==undefined){const n=Number(minPrice);if(!Number.isFinite(n)||n<0)return res.status(400).json({error:'minPrice must be a non-negative number'});clauses.push('ticket_price >= ?');params.push(n);}
 if(maxPrice!==undefined){const n=Number(maxPrice);if(!Number.isFinite(n)||n<0)return res.status(400).json({error:'maxPrice must be a non-negative number'});clauses.push('ticket_price <= ?');params.push(n);}
 res.json(db.prepare(`SELECT * FROM events WHERE ${clauses.join(' AND ')} ORDER BY date_time ASC`).all(...params));
});
app.post('/api/events',auth,admin,(req,res)=>{
 const input=validate(eventSchema,req.body);
 if(new Date(input.date_time)<=new Date()) return res.status(400).json({error:'Event date and time must be in the future'});
 try {const r=db.prepare('INSERT INTO events(event_code,name,venue,category,date_time,ticket_price,seats_available) VALUES(@event_code,@name,@venue,@category,@date_time,@ticket_price,@seats_available)').run(input);res.status(201).json(db.prepare('SELECT * FROM events WHERE id=?').get(r.lastInsertRowid));}
 catch(e){if(e.code==='SQLITE_CONSTRAINT_UNIQUE')return res.status(409).json({error:'Event code already exists'});throw e;}
});
app.put('/api/events/:id',auth,admin,(req,res)=>{
 const {id}=validate(idParam,req.params);const input=validate(eventSchema,req.body);
 if(new Date(input.date_time)<=new Date())return res.status(400).json({error:'Event date and time must be in the future'});
 if(!db.prepare('SELECT id FROM events WHERE id=?').get(id))return res.status(404).json({error:'Event not found'});
 try {db.prepare('UPDATE events SET event_code=@event_code,name=@name,venue=@venue,category=@category,date_time=@date_time,ticket_price=@ticket_price,seats_available=@seats_available WHERE id=@id').run({...input,id});res.json(db.prepare('SELECT * FROM events WHERE id=?').get(id));}
 catch(e){if(e.code==='SQLITE_CONSTRAINT_UNIQUE')return res.status(409).json({error:'Event code already exists'});throw e;}
});
app.delete('/api/events/:id',auth,admin,(req,res)=>{
 const {id}=validate(idParam,req.params);const event=db.prepare('SELECT id FROM events WHERE id=?').get(id);if(!event)return res.status(404).json({error:'Event not found'});
 if(db.prepare("SELECT id FROM bookings WHERE event_id=? AND status='confirmed'").get(id))return res.status(409).json({error:'Cannot delete an event with confirmed bookings'});
 db.prepare('DELETE FROM bookings WHERE event_id=?').run(id);db.prepare('DELETE FROM events WHERE id=?').run(id);res.status(204).send();
});

app.post('/api/events/:id/book',auth,(req,res)=>{
 const {id}=validate(idParam,req.params);const input=validate(z.object({tickets:z.number().int().min(1)}),req.body);
 const book=db.transaction(()=>{
  const event=db.prepare('SELECT * FROM events WHERE id=?').get(id);if(!event){const e=new Error('Event not found');e.status=404;throw e;}
  if(new Date(event.date_time)<=new Date()){const e=new Error('This event has already started');e.status=400;throw e;}
  if(input.tickets>event.seats_available){const e=new Error('Not enough seats available');e.status=400;throw e;}
  db.prepare('UPDATE events SET seats_available=seats_available-? WHERE id=?').run(input.tickets,id);
  const total=Math.round(event.ticket_price*input.tickets*100)/100;
  const result=db.prepare("INSERT INTO bookings(user_id,event_id,tickets,total_price,status) VALUES(?,?,?,?, 'confirmed')").run(req.user.id,id,input.tickets,total);
  return db.prepare('SELECT b.*,e.name AS event_name,e.event_code FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.id=?').get(result.lastInsertRowid);
 });
 try{res.status(201).json(book());}catch(e){res.status(e.status||500).json({error:e.message||'Booking failed'});}
});
app.post('/api/events/:id/add-seats',auth,admin,(req,res)=>{
 const {id}=validate(idParam,req.params);const input=validate(z.object({seats:z.number().int().min(1)}),req.body);
 const result=db.prepare('UPDATE events SET seats_available=seats_available+? WHERE id=?').run(input.seats,id);if(!result.changes)return res.status(404).json({error:'Event not found'});res.json(db.prepare('SELECT * FROM events WHERE id=?').get(id));
});
app.get('/api/bookings/me',auth,(req,res)=>res.json(db.prepare('SELECT b.*,e.name AS event_name,e.event_code,e.venue,e.date_time,e.category FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.user_id=? ORDER BY b.booked_at DESC').all(req.user.id)));
app.post('/api/bookings/:id/cancel',auth,(req,res)=>{
 const {id}=validate(idParam,req.params);
 const cancel=db.transaction(()=>{
  const booking=db.prepare('SELECT b.*,e.date_time FROM bookings b JOIN events e ON e.id=b.event_id WHERE b.id=?').get(id);
  if(!booking){const e=new Error('Booking not found');e.status=404;throw e;}
  if(booking.user_id!==req.user.id){const e=new Error('You can only cancel your own bookings');e.status=403;throw e;}
  if(booking.status==='cancelled'){const e=new Error('Booking is already cancelled');e.status=409;throw e;}
  if(new Date(booking.date_time)<=new Date()){const e=new Error('Bookings can only be cancelled before the event starts');e.status=400;throw e;}
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(id);db.prepare('UPDATE events SET seats_available=seats_available+? WHERE id=?').run(booking.tickets,booking.event_id);
  return db.prepare('SELECT * FROM bookings WHERE id=?').get(id);
 });
 try{res.json(cancel());}catch(e){res.status(e.status||500).json({error:e.message||'Cancellation failed'});}
});

app.use((err,req,res,next)=>{console.error(err);res.status(err.status||500).json({error:err.status?err.message:'Internal server error'});});
