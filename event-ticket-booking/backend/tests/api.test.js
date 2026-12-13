import { beforeEach, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
process.env.DATABASE_FILE=':memory:';
process.env.JWT_SECRET='test-secret-that-is-long-enough';
const { app }=await import('../src/app.js');
const { db }=await import('../src/db.js');
const future=()=>new Date(Date.now()+86400000*10).toISOString();
let userToken,adminToken,eventId;
async function register(email='user@example.com') { const r=await request(app).post('/api/auth/register').send({name:'Test User',email,password:'password123'});return r.body; }
async function createEvent(token=adminToken,code='EVT-001',seats=5) {const r=await request(app).post('/api/events').set('Authorization',`Bearer ${token}`).send({event_code:code,name:'Live Concert',venue:'City Arena',category:'concert',date_time:future(),ticket_price:100,seats_available:seats});return r;}
beforeEach(async()=>{
 db.exec('DELETE FROM bookings; DELETE FROM events; DELETE FROM users;');
 const user=await register();userToken=user.token;
 const hash='$2a$10$7EqJtq98hPqEX7fNZaFWoO5u5n3wQxY7mM8J7f6M8J7f6M8J7f6M8';
 const bcrypt=(await import('bcryptjs')).default;
 const adminHash=await bcrypt.hash('adminpass123',4);
 db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES('Admin','admin@example.com',?,'admin')").run(adminHash);
 const login=await request(app).post('/api/auth/login').send({email:'admin@example.com',password:'adminpass123'});adminToken=login.body.token;
 const event=await createEvent();eventId=event.body.id;
});
afterAll(()=>db.close());
describe('Authentication',()=>{
 it('registers a user and returns a token',async()=>{const r=await request(app).post('/api/auth/register').send({name:'Another User',email:'another@example.com',password:'password123'});expect(r.status).toBe(201);expect(r.body.token).toBeTruthy();});
 it('rejects duplicate email addresses',async()=>{const r=await request(app).post('/api/auth/register').send({name:'Test User',email:'user@example.com',password:'password123'});expect(r.status).toBe(409);});
 it('rejects invalid login credentials',async()=>{const r=await request(app).post('/api/auth/login').send({email:'user@example.com',password:'wrongpass'});expect(r.status).toBe(401);});
});
describe('Events and bookings',()=>{
 it('requires authentication for events',async()=>{expect((await request(app).get('/api/events')).status).toBe(401);});
 it('allows only admins to create events',async()=>{const r=await request(app).post('/api/events').set('Authorization',`Bearer ${userToken}`).send({});expect(r.status).toBe(403);});
 it('rejects duplicate event codes',async()=>{expect((await createEvent(adminToken,'EVT-001')).status).toBe(409);});
 it('books tickets and decreases available seats',async()=>{const r=await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:2});expect(r.status).toBe(201);expect(r.body.total_price).toBe(200);expect(db.prepare('SELECT seats_available FROM events WHERE id=?').get(eventId).seats_available).toBe(3);});
 it('rejects invalid ticket counts without changing seats',async()=>{const r=await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:0});expect(r.status).toBe(400);expect(db.prepare('SELECT seats_available FROM events WHERE id=?').get(eventId).seats_available).toBe(5);});
 it('rejects bookings beyond available capacity',async()=>{const r=await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:6});expect(r.status).toBe(400);expect(db.prepare('SELECT seats_available FROM events WHERE id=?').get(eventId).seats_available).toBe(5);});
 it('lists a user booking and restores seats on cancellation',async()=>{const b=await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:2});const list=await request(app).get('/api/bookings/me').set('Authorization',`Bearer ${userToken}`);expect(list.body).toHaveLength(1);const c=await request(app).post(`/api/bookings/${b.body.id}/cancel`).set('Authorization',`Bearer ${userToken}`);expect(c.body.status).toBe('cancelled');expect(db.prepare('SELECT seats_available FROM events WHERE id=?').get(eventId).seats_available).toBe(5);});
 it('prevents a different user from cancelling a booking',async()=>{const b=await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:1});const other=await register('other@example.com');const c=await request(app).post(`/api/bookings/${b.body.id}/cancel`).set('Authorization',`Bearer ${other.token}`);expect(c.status).toBe(403);});
 it('prevents cancelling the same booking twice',async()=>{const b=await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:1});const url=`/api/bookings/${b.body.id}/cancel`;await request(app).post(url).set('Authorization',`Bearer ${userToken}`);const again=await request(app).post(url).set('Authorization',`Bearer ${userToken}`);expect(again.status).toBe(409);});
 it('supports event search',async()=>{const r=await request(app).get('/api/events/search?category=concert&minPrice=50').set('Authorization',`Bearer ${userToken}`);expect(r.status).toBe(200);expect(r.body).toHaveLength(1);});
 it('allows admins to add seats',async()=>{const r=await request(app).post(`/api/events/${eventId}/add-seats`).set('Authorization',`Bearer ${adminToken}`).send({seats:10});expect(r.status).toBe(200);expect(r.body.seats_available).toBe(15);});
 it('allows admins to update an event',async()=>{const r=await request(app).put(`/api/events/${eventId}`).set('Authorization',`Bearer ${adminToken}`).send({event_code:'EVT-UPDATED',name:'Updated Concert',venue:'New Arena',category:'concert',date_time:future(),ticket_price:150,seats_available:8});expect(r.status).toBe(200);expect(r.body.name).toBe('Updated Concert');});
 it('rejects booking a past event',async()=>{const past=new Date(Date.now()-86400000).toISOString();const r=await request(app).post('/api/events').set('Authorization',`Bearer ${adminToken}`).send({event_code:'PAST-01',name:'Past Event',venue:'Old Hall',category:'theatre',date_time:past,ticket_price:10,seats_available:5});expect(r.status).toBe(400);});
 it('allows admins to delete an event without confirmed bookings',async()=>{const created=await createEvent(adminToken,'DELETE-ME');const r=await request(app).delete(`/api/events/${created.body.id}`).set('Authorization',`Bearer ${adminToken}`);expect(r.status).toBe(204);});
 it('prevents deleting an event with confirmed bookings',async()=>{await request(app).post(`/api/events/${eventId}/book`).set('Authorization',`Bearer ${userToken}`).send({tickets:1});const r=await request(app).delete(`/api/events/${eventId}`).set('Authorization',`Bearer ${adminToken}`);expect(r.status).toBe(409);});
});
