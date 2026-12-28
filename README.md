# BillMate

Enterprise billing, dual-unit wholesale/retail inventory, customer credit ledger, and payment collections application.

> **UI Source of Truth:** All finalized Google Stitch designs (13 screens + design system) are preserved untouched inside `stitch_enterprise_billing_inventory_suite/`.

## Tech Stack

- **Frontend (`client/`):** React + Vite + TypeScript
- **Backend (`server/`):** Node.js + Express + TypeScript
- **Database:** MongoDB Atlas
- **ODM:** Mongoose
- **Validation:** Zod
- **Code Quality:** ESLint (flat config) + Prettier

## Project Structure

```text
BillMate/
├── stitch_enterprise_billing_inventory_suite/  # Finalized Stitch UI designs (DO NOT MODIFY)
├── client/                                     # React + Vite + TypeScript frontend
├── server/                                     # Node.js + Express + TypeScript backend
├── docs/
│   └── billmate_technical_analysis.md          # Complete technical analysis & roadmap
├── .gitignore
├── .prettierrc
├── .prettierignore
├── package.json                                # Root scripts to manage client & server
└── README.md
```

## Getting Started

### 1. Environment Variables

Copy the example files and configure your values (do not commit `.env` files):

```bash
cp client/.env.example client/.env
cp server/.env.example server/.env
```

Update `MONGODB_URI` in `server/.env` with your MongoDB Atlas connection string before Phase 1 database work begins.

### 2. Install Dependencies

```bash
npm install
npm run install:all
```

### 3. Run in Development

Run both frontend and backend together:

```bash
npm run dev
```

Or run them independently:

```bash
# Frontend (http://localhost:5173)
npm run dev:client

# Backend (http://localhost:5000)
npm run dev:server
```

Health check endpoint: `GET http://localhost:5000/api/health`

## Available Root Scripts

| Script                 | Description                                       |
| ---------------------- | ------------------------------------------------- |
| `npm run dev`          | Start client and server concurrently              |
| `npm run dev:client`   | Start Vite React dev server                       |
| `npm run dev:server`   | Start Express TypeScript dev server (`tsx watch`) |
| `npm run build`        | Build both client and server                      |
| `npm run typecheck`    | Run TypeScript checks in both apps                |
| `npm run lint`         | Run ESLint in both apps                           |
| `npm run format`       | Format source and docs with Prettier              |
| `npm run format:check` | Check formatting without modifying files          |

## Git Workflow

- `main`: stable milestone branch
- `develop`: ongoing phase-wise development branch (create after the initial commit on `main`)
- Never commit `.env` files, credentials, API keys, `node_modules/`, or `dist/` build outputs.
- Keep `stitch_enterprise_billing_inventory_suite/` tracked as the design reference.

See [`docs/billmate_technical_analysis.md`](docs/billmate_technical_analysis.md) for the complete screen analysis, architecture, data model, API plan, and phased roadmap.
