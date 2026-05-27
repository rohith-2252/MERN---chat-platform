const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mongoose = require('mongoose');
const cors = require('cors');

// 1. Initialize 'app' FIRST
const app = express();

// 2. MIDDLEWARE (Order is important here)
app.use(cors());
// Set limits BEFORE other routes to allow large profile pictures
app.use(express.json({ limit: '5mb' })); 
app.use(express.urlencoded({ limit: '5mb', extended: true }));

// 3. DATABASE CONNECTION
mongoose.connect('mongodb://127.0.0.1:27017/chatDB')
    .then(() => console.log("✅ MongoDB Connected"))
    .catch(err => console.log("❌ DB Error:", err));

// 4. SCHEMAS
const userSchema = new mongoose.Schema({
    name: String,
    username: { type: String, unique: true },
    email: { type: String, unique: true },
    password: { type: String, required: true },
    profilePic: { type: String, default: "" } 
});
const User = mongoose.model('User', userSchema);

const messageSchema = new mongoose.Schema({
    senderId: String,
    receiverId: String,
    text: String,
    timestamp: { type: Date, default: Date.now }
});
const Message = mongoose.model('Message', messageSchema);

// 5. ROUTES
app.post('/api/signup', async (req, res) => {
    try {
        const newUser = new User(req.body);
        await newUser.save();
        res.status(201).send({ message: "User Created", id: newUser._id });
    } catch (err) { 
        res.status(400).send({ error: "User already exists" }); 
    }
});

app.post('/api/login', async (req, res) => {
    const { identifier, password } = req.body;
    const user = await User.findOne({ 
        $or: [{ email: identifier }, { username: identifier }], 
        password 
    });
    if (user) res.send(user);
    else res.status(401).send({ error: "Invalid credentials" });
});

app.post('/api/user/update-pic', async (req, res) => {
    const { userId, image } = req.body;
    try {
        await User.findByIdAndUpdate(userId, { profilePic: image });
        res.send({ success: true });
    } catch (err) {
        res.status(500).send({ error: "Failed to update photo" });
    }
});

app.get('/api/users', async (req, res) => {
    // We include profilePic so other users can see your avatar in the list
    const users = await User.find({}, 'name username profilePic');
    res.send(users);
});
// Ensure this route exists to fetch history between two specific users
app.get('/api/messages/:user1/:user2', async (req, res) => {
    try {
        const messages = await Message.find({
            $or: [
                { senderId: req.params.user1, receiverId: req.params.user2 },
                { senderId: req.params.user2, receiverId: req.params.user1 }
            ]
        }).sort({ timestamp: 1 }); // 1 = Oldest first, -1 = Newest first
        res.send(messages);
    } catch (err) {
        res.status(500).send({ error: "Could not fetch conversation" });
    }
});

app.get('/api/messages/:user1/:user2', async (req, res) => {
    const messages = await Message.find({
        $or: [
            { senderId: req.params.user1, receiverId: req.params.user2 },
            { senderId: req.params.user2, receiverId: req.params.user1 }
        ]
    }).sort('timestamp');
    res.send(messages);
});

// 6. SOCKETS & SERVER START
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "http://localhost:3000" } });

io.on('connection', (socket) => {
    socket.on('join_room', (userId) => {
        socket.join(userId);
        console.log(`User ${userId} joined their private room`);
    });

    socket.on('send_private_message', async (data) => {
        const msg = new Message(data);
        await msg.save();
        // Emits to the specific receiver's room
        io.to(data.receiverId).emit('receive_private_message', data); 
    });
});

server.listen(5000, () => console.log("🚀 Server running on port 5000"));