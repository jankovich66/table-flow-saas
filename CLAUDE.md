# Project: Restaurant Live Table & Reservation SaaS (MVP)

## Tech Stack
- **Backend:** NestJS (TypeScript), PostgreSQL (running in Docker on localhost:5436, db: `table_flow`, user: `postgres`, password: `postgrespassword`), Prisma ORM, Socket.io (`@nestjs/websockets`), `class-validator`, Swagger.
- **Frontend:** Angular (standalone components, Signals for state management), Tailwind CSS, Socket.io-client.
- **Infrastructure:** Docker Compose for local PostgreSQL (`5436:5432`).

## Architecture & Coding Rules
1. **Strict TypeScript:** No `any` types. Keep backend DTOs and frontend models strictly aligned.
2. **Concurrency Safety:** Table reservations MUST use PostgreSQL transactions (`$transaction`) and check overlapping time slots (`startTime` to `endTime`, default duration 2 hours) to prevent double-booking.
3. **Real-Time Updates:** Any change in table status (reserved, occupied by walk-in, freed, or temporarily locked) MUST emit a WebSocket event scoped to that `restaurantId` room.
4. **UI/UX Standard:** Clean, modern, dark-mode friendly SaaS aesthetic using Tailwind CSS. The floor plan MUST be rendered as a responsive, interactive SVG with visual chairs around tables, clear status colors (Emerald = Free, Amber = Held/Pending, Rose = Reserved/Occupied), and smooth transitions.
5. **Workflow:** Always propose a brief plan before modifying multiple files. Run build/lint checks after major changes. Never delete existing database migrations without explicit permission.
