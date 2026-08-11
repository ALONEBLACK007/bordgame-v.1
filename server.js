const express = require('express');
const cors = require('cors');
const path = require('path');
const http = require('http');
const { Server } = require('socket.io');

const authRoutes = require('./src/authRoutes');
const cellRoutes = require('./src/cellRoutes');
const game = require('./src/game');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } }); // dev only — จำกัด origin ตอน deploy จริง

const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', authRoutes);
app.use('/api', cellRoutes);
app.get('/api/health', (req, res) => res.json({ ok: true }));

/* ============================================================
   SOCKET.IO — เลเยอร์เกม real-time (คนละส่วนกับ REST admin API
   แต่ใช้ store.js/cells ชุดเดียวกัน — แอดมินแก้ช่องแล้วมีผลกับ
   เกมที่กำลังเล่นอยู่ทันที เพราะอ่านจากไฟล์เดียวกันทุกครั้ง)
   ============================================================ */
io.on('connection', (socket) => {
  socket.on('join', ({ sessionId, playerName, playerToken }) => {
    const sid = sessionId || 'default-room';
    const session = game.getOrCreateSession(sid);
    socket.join(sid);
    socket.data.sessionId = sid;

    const playerKey = typeof playerToken === 'string' && playerToken.trim() ? playerToken.trim() : `player-${socket.id}`;
    const player = game.addPlayer(session, socket.id, playerName, playerKey);
    game.addLog(session, `${playerName || 'ผู้เล่นใหม่'} เข้าร่วมโต๊ะ`);

    io.to(sid).emit('state_update', game.publicState(session));
    io.to(sid).emit('gm_log', session.logs[0]);
  });

  socket.on('buy_property', () => {
    const sid = socket.data.sessionId;
    if (!sid) return socket.emit('error_msg', 'กรุณาเข้าร่วมเกมก่อน');
    const session = game.getOrCreateSession(sid);
    const result = game.buyProperty(io, session, socket.id);
    if (result.error) socket.emit('error_msg', result.error);
  });

  socket.on('sell_property', ({ cellId }) => {
    const sid = socket.data.sessionId;
    if (!sid) return socket.emit('error_msg', 'กรุณาเข้าร่วมเกมก่อน');
    const session = game.getOrCreateSession(sid);
    const result = game.sellProperty(io, session, socket.id, cellId);
    if (result.error) socket.emit('error_msg', result.error);
  });

  socket.on('transfer_property', ({ cellId, targetPlayerId }) => {
    const sid = socket.data.sessionId;
    if (!sid) return socket.emit('error_msg', 'กรุณาเข้าร่วมเกมก่อน');
    const session = game.getOrCreateSession(sid);
    const result = game.transferProperty(io, session, socket.id, cellId, targetPlayerId);
    if (result.error) socket.emit('error_msg', result.error);
  });

  socket.on('skip_property', () => {
    const sid = socket.data.sessionId;
    if (!sid) return socket.emit('error_msg', 'กรุณาเข้าร่วมเกมก่อน');
    const session = game.getOrCreateSession(sid);
    const result = game.skipPropertyPurchase(io, session, socket.id);
    if (result.error) socket.emit('error_msg', result.error);
  });

  socket.on('roll_dice', async () => {
    const sid = socket.data.sessionId;
    if (!sid) return socket.emit('error_msg', 'กรุณา join ก่อนทอยลูกเต๋า');
    const session = game.getOrCreateSession(sid);
    const result = await game.handleRollDice(io, session, socket.id);
    if (result.error) socket.emit('error_msg', result.error);
  });

  socket.on('disconnect', () => {
    const sid = socket.data.sessionId;
    if (!sid) return;
    const session = game.getOrCreateSession(sid);
    game.removePlayerBySocket(session, socket.id);
    io.to(sid).emit('state_update', game.publicState(session));
  });
});

server.listen(PORT, () => {
  console.log(`Board API + Realtime running: http://localhost:${PORT}`);
  console.log(`Admin panel:                  http://localhost:${PORT}/admin.html`);
  console.log(`Play (real-time game):        http://localhost:${PORT}/play.html`);
});
