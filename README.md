# POS para eventos

Plantilla inicial para un POS orientado a eventos.
Incluye Docker, docker-compose y configuración básica para desplegar en Vercel.

Rápido inicio:

1. Copiar .env.example a .env y completar valores.
2. Construir y levantar con Docker (desarrollo):
   docker-compose up --build
3. Iniciar localmente sin Docker:
   npm install
   npm start

Notas:
- Ajustar package.json y dependencias según el stack final (Express, Sequelize/TypeORM, etc.).
- Vercel puede desplegar el endpoint usando @vercel/node.
