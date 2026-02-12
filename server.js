// server.js
const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const dotenv = require('dotenv');
const path = require('path');
const mongoose = require('mongoose');
const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Session
app.use(session({
    secret: process.env.SESSION_SECRET || 'vpn-secret-key-2025',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 3600000 }
}));

app.use(flash());

// Database Connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/vpn-service').then(() => console.log('✅ MongoDB Connected'))
    .catch(err => console.log('❌ MongoDB Error:', err));

// User Schema
const UserSchema = new mongoose.Schema({
    username: { type: String, unique: true, required: true },
    password: String,
    email: String,
    vpnAccounts: [{
        serviceType: String,
        serverLocation: String,
        username: String,
        password: String,
        configData: Object,
        expiryDate: Date,
        createdAt: { type: Date, default: Date.now },
        status: { type: String, default: 'active' }
    }],
    createdAt: { type: Date, default: Date.now }
});

const User = mongoose.model('User', UserSchema);

// VPN Account Schema untuk tracking
const VPNAccountSchema = new mongoose.Schema({
    accountId: { type: String, unique: true },
    userId: mongoose.Schema.Types.ObjectId,
    serviceType: String,
    serverId: String,
    configJson: Object,
    createdAt: Date,
    expiryDate: Date,
    lastUsed: Date,
    bandwidth: { type: Number, default: 0 }
});

const VPNAccount = mongoose.model('VPNAccount', VPNAccountSchema);

// Server Configuration
const SERVERS = {
    v2ray: [
        { id: 'sg-01', location: 'Singapore', ip: 'sg1.vpn-free.net', port: 443, protocol: 'vless', load: 32 },
        { id: 'jp-01', location: 'Tokyo', ip: 'jp1.vpn-free.net', port: 443, protocol: 'vless', load: 45 },
        { id: 'us-01', location: 'Los Angeles', ip: 'us1.vpn-free.net', port: 443, protocol: 'vless', load: 28 },
        { id: 'de-01', location: 'Frankfurt', ip: 'de1.vpn-free.net', port: 443, protocol: 'vless', load: 55 }
    ],
    trojan: [
        { id: 'tr-sg-01', location: 'Singapore', ip: 'tr-sg.vpn-free.net', port: 443, load: 38 },
        { id: 'tr-us-01', location: 'USA', ip: 'tr-us.vpn-free.net', port: 443, load: 42 },
        { id: 'tr-jp-01', location: 'Japan', ip: 'tr-jp.vpn-free.net', port: 443, load: 30 },
        { id: 'tr-de-01', location: 'Germany', ip: 'tr-de.vpn-free.net', port: 443, load: 25 },
        { id: 'tr-fr-01', location: 'France', ip: 'tr-fr.vpn-free.net', port: 443, load: 20 }
    ],
    openvpn: [
        { id: 'ov-sg-01', location: 'Singapore', ip: 'ov-sg.vpn-free.net', port: 1194, load: 48 },
        { id: 'ov-us-01', location: 'USA', ip: 'ov-us.vpn-free.net', port: 1194, load: 52 },
        { id: 'ov-jp-01', location: 'Japan', ip: 'ov-jp.vpn-free.net', port: 1194, load: 35 },
        { id: 'ov-de-01', location: 'Germany', ip: 'ov-de.vpn-free.net', port: 1194, load: 41 },
        { id: 'ov-nl-01', location: 'Netherlands', ip: 'ov-nl.vpn-free.net', port: 1194, load: 29 },
        { id: 'ov-ca-01', location: 'Canada', ip: 'ov-ca.vpn-free.net', port: 1194, load: 33 }
    ],
    wireguard: [
        { id: 'wg-sg-01', location: 'Singapore', ip: 'wg-sg.vpn-free.net', port: 51820, load: 18 }
    ],
    pptp: [
        { id: 'pp-sg-01', location: 'Singapore', ip: 'pp-sg.vpn-free.net', port: 1723, load: 15 },
        { id: 'pp-us-01', location: 'USA', ip: 'pp-us.vpn-free.net', port: 1723, load: 22 }
    ]
};

// Routes
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// API Routes
app.get('/api/servers', (req, res) => {
    res.json({
        success: true,
        data: SERVERS,
        total: Object.values(SERVERS).flat().length
    });
});

// CREATE VPN ACCOUNT
app.post('/api/create-account', async (req, res) => {
    try {
        const { serviceType, serverId, username } = req.body;

        // Validasi
        if (!serviceType || !serverId) {
            return res.status(400).json({
                success: false,
                message: 'Service type and server ID required'
            });
        }

        // Cari server yang tersedia
        let selectedServer = null;
        let serverList = SERVERS[serviceType];

        if (serverId === 'auto') {
            // Auto select server dengan load terendah
            selectedServer = serverList.reduce((min, server) =>
                server.load < min.load ? server : min
            );
        } else {
            selectedServer = serverList.find(s => s.id === serverId);
        }

        if (!selectedServer) {
            return res.status(404).json({
                success: false,
                message: 'Server not found'
            });
        }

        // Generate credentials
        const accountUsername = username || `user-${uuidv4().slice(0, 8)}`;
        const accountPassword = uuidv4().slice(0, 16);
        const expiryDate = new Date();
        expiryDate.setDate(expiryDate.getDate() + 7); // 7 hari gratis

        // Generate konfigurasi berdasarkan service type
        let configData = {};

        switch (serviceType) {
            case 'v2ray':
                configData = generateV2RayConfig(selectedServer, accountUsername, accountPassword);
                break;
            case 'trojan':
                configData = generateTrojanConfig(selectedServer, accountPassword);
                break;
            case 'openvpn':
                configData = generateOpenVPNConfig(selectedServer, accountUsername, accountPassword);
                break;
            case 'wireguard':
                configData = generateWireGuardConfig(selectedServer);
                break;
            case 'pptp':
                configData = generatePPTPConfig(selectedServer, accountUsername, accountPassword);
                break;
            default:
                configData = { server: selectedServer.ip, port: selectedServer.port };
        }

        // Simpan ke database (jika user terdaftar)
        // Untuk demo, kita generate response langsung

        // Update server load (simulasi)
        selectedServer.load += 5;

        res.json({
            success: true,
            message: 'VPN account created successfully!',
            data: {
                accountId: uuidv4(),
                serviceType,
                server: selectedServer,
                credentials: {
                    username: accountUsername,
                    password: accountPassword
                },
                config: configData,
                expiryDate: expiryDate,
                downloadLinks: generateDownloadLinks(serviceType, configData)
            }
        });

    } catch (error) {
        console.error('Error creating account:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to create VPN account'
        });
    }
});

// Generate V2Ray Vless Config
function generateV2RayConfig(server, username, password) {
    const uuid = uuidv4();
    const vlessLink = `vless://${uuid}@${server.ip}:${server.port}?type=tcp&security=none&flow=xtls-rprx-direct#VPN-Free-${server.location}`;

    return {
        protocol: 'vless',
        address: server.ip,
        port: server.port,
        id: uuid,
        encryption: 'none',
        flow: 'xtls-rprx-direct',
        network: 'tcp',
        headerType: 'none',
        vlessLink: vlessLink,
        clientConfig: {
            android: vlessLink,
            windows: vlessLink,
            ios: vlessLink
        }
    };
}

// Generate Trojan Config
function generateTrojanConfig(server, password) {
    const trojanLink = `trojan://${password}@${server.ip}:${server.port}?security=tls&sni=${server.ip}#Trojan-${server.location}`;

    return {
        protocol: 'trojan',
        address: server.ip,
        port: server.port,
        password: password,
        security: 'tls',
        sni: server.ip,
        trojanLink: trojanLink
    };
}

// Generate OpenVPN Config
function generateOpenVPNConfig(server, username, password) {
    const ovpnConfig = `client
dev tun
proto tcp
remote ${server.ip} ${server.port}
resolv-retry infinite
nobind
persist-key
persist-tun
remote-cert-tls server
auth SHA256
cipher AES-256-CBC
verb 3
<ca>
-----BEGIN CERTIFICATE-----
MIIFazCCA1OgAwIBAgIU...
-----END CERTIFICATE-----
</ca>
auth-user-pass
auth-nocache`;

    return {
        protocol: 'openvpn',
        config: ovpnConfig,
        username: username,
        password: password,
        downloadUrl: `/config/openvpn/${server.id}.ovpn`
    };
}

// Generate WireGuard Config
function generateWireGuardConfig(server) {
    const privateKey = uuidv4().replace(/-/g, '').slice(0, 44);
    const publicKey = uuidv4().replace(/-/g, '').slice(0, 44);

    const wgConfig = `[Interface]
PrivateKey = ${privateKey}
Address = 10.0.0.2/32
DNS = 8.8.8.8

[Peer]
PublicKey = ${publicKey}
Endpoint = ${server.ip}:${server.port}
AllowedIPs = 0.0.0.0/0
PersistentKeepalive = 25`;

    return {
        protocol: 'wireguard',
        config: wgConfig,
        privateKey: privateKey,
        publicKey: publicKey,
        downloadUrl: `/config/wireguard/${server.id}.conf`
    };
}

// Generate PPTP/L2TP Config
function generatePPTPConfig(server, username, password) {
    return {
        protocol: 'pptp',
        server: server.ip,
        username: username,
        password: password,
        encryption: '128-bit MPPE',
        dns: ['8.8.8.8', '8.8.4.4'],
        instructions: {
            windows: 'Go to Network Settings > VPN > Add VPN > PPTP',
            android: 'Settings > Network > VPN > Add PPTP',
            ios: 'Settings > General > VPN > Add Configuration > PPTP',
            macos: 'System Preferences > Network > VPN > PPTP'
        }
    };
}

// Generate download links
function generateDownloadLinks(serviceType, config) {
    const links = {
        v2ray: {
            android: 'https://play.google.com/store/apps/details?id=com.v2ray.ang',
            ios: 'https://apps.apple.com/app/shadowrocket/id932747118',
            windows: 'https://github.com/2dust/v2rayN/releases',
            macos: 'https://github.com/yanue/V2rayU/releases'
        },
        trojan: {
            android: 'https://play.google.com/store/apps/details?id=com.trojan.client',
            ios: 'https://apps.apple.com/app/trojan-client/id123456789',
            windows: 'https://github.com/trojan-gfw/trojan/releases'
        },
        openvpn: {
            android: 'https://play.google.com/store/apps/details?id=net.openvpn.openvpn',
            ios: 'https://apps.apple.com/app/openvpn-connect/id590379981',
            windows: 'https://openvpn.net/client/',
            macos: 'https://openvpn.net/client/'
        }
    };

    return links[serviceType] || {};
}

// Dashboard route (untuk demo)
app.get('/dashboard', async (req, res) => {
    try {
        // Demo account
        const demoAccounts = [
            {
                serviceType: 'V2Ray Vless',
                serverLocation: 'Singapore',
                username: 'user-sg-1234',
                expiryDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                status: 'active',
                config: generateV2RayConfig(SERVERS.v2ray[0], 'demo', 'pass123')
            },
            {
                serviceType: 'Trojan VPN',
                serverLocation: 'USA',
                username: 'user-us-5678',
                expiryDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                status: 'active',
                config: generateTrojanConfig(SERVERS.trojan[1], 'pass456')
            }
        ];

        res.render('dashboard', {
            user: { username: 'DemoUser' },
            accounts: demoAccounts
        });
    } catch (err) {
        console.error('Dashboard Error:', err);
        res.status(500).send('Internal Server Error');
    }
});

// Server status endpoint
app.get('/api/status', async (req, res) => {
    const serverStatus = {};

    for (const [type, servers] of Object.entries(SERVERS)) {
        serverStatus[type] = servers.map(s => ({
            ...s,
            status: s.load < 80 ? 'online' : 'busy',
            ping: Math.floor(Math.random() * 50) + 10 // Simulasi ping
        }));
    }

    res.json({
        success: true,
        timestamp: new Date(),
        servers: serverStatus,
        totalActiveUsers: Math.floor(Math.random() * 1000) + 500,
        totalBandwidth: '∞ Unlimited'
    });
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 VPN Service running on http://localhost:${PORT}`);
    console.log(`📱 Landing page: http://localhost:${PORT}`);
    console.log(`🖥️ API endpoint: http://localhost:${PORT}/api`);
});