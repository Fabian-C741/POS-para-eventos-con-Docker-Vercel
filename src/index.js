const http = require('http');
const fs = require('fs');
const path = require('path');

const templatePath = path.join(__dirname, 'app.html');
const appHtml = fs.readFileSync(templatePath, 'utf8');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin2025';
const TRANSFER_ALIAS = process.env.TRANSFER_ALIAS || 'ALIAS-DE-EVENTO-123';

const state = {
  products: [
    { id: 'gaseosa-1l', name: 'Gaseosa 1L', price: 1200, stock: 40, category: 'Bebidas' },
    { id: 'agua-saborizada', name: 'Agua saborizada', price: 900, stock: 24, category: 'Bebidas' },
    { id: 'agua-1.5', name: 'Agua 1.5L', price: 1100, stock: 18, category: 'Bebidas' },
    { id: 'agua-1l', name: 'Agua 1L', price: 800, stock: 30, category: 'Bebidas' },
    { id: 'hamburguesa', name: 'Hamburguesa', price: 2500, stock: 14, category: 'Comidas' },
    { id: 'papas', name: 'Papas fritas', price: 1800, stock: 16, category: 'Comidas' }
  ],
  sales: [],
  transfers: [],
  cash: { current: 0, closes: [] },
  adminSessions: []
};

function createId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (error) {
        reject(new Error('Body inválido'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function sendHtml(res, payload) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function getToken(req) {
  return req.headers['x-admin-token'] || '';
}

function isAdmin(req) {
  const token = getToken(req);
  return Boolean(state.adminSessions.find((session) => session.token === token));
}

function buildReport() {
  const productSales = {};
  state.sales.forEach((sale) => {
    sale.items.forEach((item) => {
      if (!productSales[item.id]) {
        productSales[item.id] = { id: item.id, name: item.name, quantity: 0, revenue: 0 };
      }
      productSales[item.id].quantity += item.quantity;
      productSales[item.id].revenue += item.price * item.quantity;
    });
  });

  const products = Object.values(productSales);
  const topProduct = products.slice().sort((a, b) => b.quantity - a.quantity)[0] || null;
  const bottomProduct = products.slice().sort((a, b) => a.quantity - b.quantity)[0] || null;
  const paymentBreakdown = state.sales.reduce((acc, sale) => {
    acc[sale.paymentMethod] = (acc[sale.paymentMethod] || 0) + 1;
    return acc;
  }, {});
  const revenue = state.sales.reduce((sum, sale) => sum + sale.total, 0);
  const averageTicket = state.sales.length ? revenue / state.sales.length : 0;

  return {
    salesCount: state.sales.length,
    revenue,
    averageTicket,
    cashCurrent: state.cash.current,
    topProduct,
    bottomProduct,
    paymentBreakdown,
    transfers: state.transfers
  };
}

function generateUniqueTransferAmount(baseTotal) {
  // baseTotal: number (e.g., 1200). Returns number with 2 decimals (e.g., 1200.37)
  // Try to avoid collisions with existing pending transfers
  const pendingAmounts = new Set(state.transfers.filter(t => t.status === 'pending').map(t => Number(t.amount).toFixed(2)));
  for (let i = 0; i < 8; i++) {
    const cents = Math.floor(Math.random() * 90) + 10; // 10..99
    const candidate = Number((Number(baseTotal) + cents / 100).toFixed(2));
    if (!pendingAmounts.has(candidate.toFixed(2))) return candidate;
  }
  // fallback: increment by 0.01 until unique
  let candidate = Number((Number(baseTotal) + 0.10).toFixed(2));
  while (pendingAmounts.has(candidate.toFixed(2))) {
    candidate = Number((candidate + 0.01).toFixed(2));
  }
  return candidate;
}

function createSale(payload) {
  if (!payload.items || !payload.items.length) {
    throw new Error('No hay productos en la venta');
  }

  const saleItems = payload.items.map((item) => ({
    id: item.id,
    name: item.name,
    price: Number(item.price),
    quantity: Number(item.quantity)
  }));

  const total = saleItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const sale = {
    id: createId('sale'),
    customerName: payload.customerName || 'Sin nombre',
    paymentMethod: payload.paymentMethod || 'cash',
    items: saleItems,
    total,
    payment_status: payload.paymentMethod === 'cash' ? 'paid' : (payload.paymentMethod === 'transfer' ? 'pending_transfer' : 'pending'),
    createdAt: new Date().toISOString()
  };

  state.sales.unshift(sale);

  // If cash, immediately increase cash current
  if (sale.paymentMethod === 'cash') {
    state.cash.current += total;
  }

  // If transfer, create a transfer record with a unique amount to simplify conciliación
  if (sale.paymentMethod === 'transfer') {
    const uniqueAmount = generateUniqueTransferAmount(total);
    const transfer = {
      id: createId('transfer'),
      sale_id: sale.id,
      amount: uniqueAmount,
      reference: `TRANS-${Date.now().toString().slice(-6)}`,
      status: 'pending',
      provider: 'manual',
      createdAt: new Date().toISOString(),
      alias: TRANSFER_ALIAS
    };
    state.transfers.unshift(transfer);
    // link transfer id to sale for convenience
    sale.transfer_id = transfer.id;
    return { sale, transfer };
  }

  return { sale };
}

function createTransfer(payload) {
  const amount = Number(payload.amount || 0);
  const reference = String(payload.reference || '').trim();
  if (!amount || !reference) {
    throw new Error('Monto y referencia son obligatorios');
  }
  const transfer = {
    id: createId('transfer'),
    amount,
    reference,
    createdAt: new Date().toISOString(),
    status: 'enviado'
  };
  state.transfers.unshift(transfer);
  return transfer;
}

function createProduct(payload) {
  const name = String(payload.name || '').trim();
  const price = Number(payload.price || 0);
  const stock = Number(payload.stock || 0);
  const category = String(payload.category || 'General').trim();
  if (!name || !price || !stock) {
    throw new Error('Nombre, precio y stock son obligatorios');
  }
  const product = {
    id: createId('product'),
    name,
    price,
    stock,
    category
  };
  state.products.unshift(product);
  return product;
}

function closeCash() {
  state.cash.closes.unshift({
    id: createId('cash-close'),
    closedAt: new Date().toISOString(),
    amount: state.cash.current
  });
  state.cash.current = 0;
  return { message: 'Caja cerrada correctamente.' };
}

async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathName = url.pathname;

  if (pathName === '/' || pathName === '/index.html') {
    sendHtml(res, appHtml);
    return;
  }

  if (pathName === '/api/health') {
    sendJson(res, 200, { ok: true, message: 'POS Eventos listo' });
    return;
  }

  if (pathName === '/api/products') {
    if (req.method === 'GET') {
      sendJson(res, 200, { products: state.products });
      return;
    }
    if (req.method === 'POST') {
      if (!isAdmin(req)) {
        sendJson(res, 401, { error: 'Sesión admin requerida' });
        return;
      }
      try {
        const body = await readBody(req);
        const product = createProduct(body);
        sendJson(res, 201, { product });
      } catch (error) {
        sendJson(res, 400, { error: error.message });
      }
      return;
    }
  }

  if (pathName.startsWith('/api/products/')) {
    const id = pathName.split('/').pop();
    if (req.method === 'DELETE') {
      if (!isAdmin(req)) {
        sendJson(res, 401, { error: 'Sesión admin requerida' });
        return;
      }
      state.products = state.products.filter((product) => product.id !== id);
      sendJson(res, 200, { ok: true });
      return;
    }
  }

  if (pathName === '/api/sales') {
    if (req.method === 'GET') {
      sendJson(res, 200, { sales: state.sales });
      return;
    }
    if (req.method === 'POST') {
      try {
        const body = await readBody(req);
        const sale = createSale(body);
        sendJson(res, 201, { sale });
      } catch (error) {
        sendJson(res, 400, { error: error.message });
      }
      return;
    }
  }

  if (pathName === '/api/reports') {
    if (req.method === 'GET') {
      sendJson(res, 200, { report: buildReport(), transfers: state.transfers });
      return;
    }
  }

  if (pathName === '/api/transfers') {
    if (req.method === 'POST') {
      try {
        const body = await readBody(req);
        const transfer = createTransfer(body);
        sendJson(res, 201, { transfer, message: `Transferencia creada para ${transfer.reference}.` });
      } catch (error) {
        sendJson(res, 400, { error: error.message });
      }
      return;
    }
  }

  if (pathName === '/api/cash/close') {
    if (req.method === 'POST') {
      if (!isAdmin(req)) {
        sendJson(res, 401, { error: 'Sesión admin requerida' });
        return;
      }
      try {
        const result = closeCash();
        sendJson(res, 200, result);
      } catch (error) {
        sendJson(res, 400, { error: error.message });
      }
      return;
    }
  }

  if (pathName === '/api/admin/login') {
    if (req.method === 'POST') {
      try {
        const body = await readBody(req);
        const candidate = String(body.password || '').trim();
        if (candidate !== ADMIN_PASSWORD) {
          sendJson(res, 401, { error: 'Contraseña incorrecta' });
          return;
        }
        const token = createId('token');
        state.adminSessions.push({ token, createdAt: new Date().toISOString() });
        sendJson(res, 200, { token, message: 'Sesión admin activa' });
      } catch (error) {
        sendJson(res, 400, { error: error.message });
      }
      return;
    }
  }

  sendJson(res, 404, { error: 'Ruta no encontrada' });
}

async function handler(req, res) {
  try {
    await handleRequest(req, res);
  } catch (error) {
    sendJson(res, 500, { error: error.message });
  }
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  const server = http.createServer(handler);
  server.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}

module.exports = handler;
