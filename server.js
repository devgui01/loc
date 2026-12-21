const express = require('express');
const path = require('path');
const fs = require('fs-extra');
const app = express();
const PORT = process.env.PORT || 3000;

// Configurar diretórios
const DATA_DIR = path.join(__dirname, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(express.json({ limit: '50mb' }));
app.use(express.static('public'));

// Endpoint para receber metadados e coordenadas
app.post('/api/telemetry', (req, res) => {
    const { id, coords, meta, timestamp } = req.body;
    const logEntry = {
        timestamp: new Date().toISOString(),
        clientId: id,
        coords,
        meta
    };
    
    // Anexar ao log JSON
    const logFile = path.join(DATA_DIR, `${id}.json`);
    let logs = [];
    if (fs.existsSync(logFile)) {
        try { logs = JSON.parse(fs.readFileSync(logFile)); } catch (e) { logs = []; }
    }
    logs.push(logEntry);
    fs.writeFileSync(logFile, JSON.stringify(logs, null, 2));
    
    res.json({ status: 'ok' });
});

// Endpoint para receber frames de imagem/vídeo (chunked upload)
app.post('/api/stream/:clientId', express.raw({ type: 'application/octet-stream', limit: '50mb' }), (req, res) => {
    const { clientId } = req.params;
    const { type, timestamp } = req.query;
    
    if (!req.body) return res.status(400).json({ error: 'No data' });
    
    const fileName = `${type}_${new Date(parseInt(timestamp)).toISOString().replace(/[:.]/g, '-')}.bin`;
    const filePath = path.join(UPLOADS_DIR, fileName);
    fs.writeFileSync(filePath, req.body);
    
    res.json({ status: 'saved', file: fileName });
});

app.listen(PORT, () => console.log(`Stealth server running on ${PORT}`));
