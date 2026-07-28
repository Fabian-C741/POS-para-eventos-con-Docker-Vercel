# POS Eventos

MVP de gestión de ventas para un encuentro o evento con ventas de comidas y bebidas.
Incluye:
- catálogo de productos
- carrito de venta
- registro de ventas con pagos en efectivo, transferencia o Mercado Pago
- panel de analítica simple (ventas, ingresos, ticket promedio, producto más/menos vendido)
- acceso admin básico con contraseña local

Rápido inicio:

1. Copiar .env.example a .env y completar valores.
2. Instalar dependencias e iniciar la app:
   npm install
   npm start
3. Abrir http://localhost:3000

Notas:
- El estado actual es una demo en memoria para validar la experiencia del usuario.
- Para producción se recomienda migrar a una base de datos persistente (Postgres/Supabase) y un sistema de autenticación real.
- Vercel puede desplegar esta app como una función Node usando @vercel/node.