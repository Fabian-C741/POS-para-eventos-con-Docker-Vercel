// Handler compatible con @vercel/node (exports) y con ejecución local
const http = require('http');

function handler(req, res) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('POS para eventos - servicio en ejecución\n');
}

module.exports = handler;

// Si se ejecuta directamente (node src/index.js), arrancar un servidor HTTP local
if (require.main === module) {
  const port = process.env.PORT || 3000;
  const server = http.createServer(handler);
  server.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });
}
