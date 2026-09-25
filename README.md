# Scrap Marketplace - Backend API

RESTful API backend for the Scrap Marketplace platform built with **Node.js**, **Express**, and **MongoDB** (Mongoose), featuring JWT authentication, Role-Based Access Control (RBAC), and Operator-scoped Vendor Management.

---

## 🛠️ Tech Stack

- **Runtime**: Node.js (ES Modules)
- **Framework**: Express.js
- **Database**: MongoDB with Mongoose ODM
- **Authentication**: JSON Web Tokens (`jsonwebtoken`) & `bcryptjs`
- **Environment**: Dotenv
- **Cross-Origin Handling**: CORS
- **Dev Tooling**: Nodemon

---

## 📁 Project Structure

```text
backend/
├── src/
│   ├── config/
│   │   └── db.js                 # MongoDB database connection
│   ├── controllers/
│   │   ├── authController.js     # Auth handler logic (register, login, getMe)
│   │   ├── productController.js  # Route handler logic (CRUD)
│   │   └── vendorController.js   # Vendor management logic (scoped to Operator)
│   ├── middleware/
│   │   ├── authMiddleware.js     # JWT verification (protect) & RBAC (authorize)
│   │   └── errorHandler.js       # Global error handling middleware
│   ├── models/
│   │   ├── Product.js            # Mongoose schema for scrap/marketplace items
│   │   ├── User.js               # Mongoose schema for users with bcrypt hashing
│   │   └── Vendor.js             # Mongoose schema for vendors scoped to Operator
│   ├── routes/
│   │   ├── authRoutes.js         # Authentication & RBAC routes
│   │   ├── productRoutes.js      # Express API routes
│   │   └── vendorRoutes.js       # Vendor management routes
│   └── server.js                 # Server entry point & middleware setup
├── .env.example                  # Template for environment variables
├── .gitignore                    # Files/directories excluded from Git
├── package.json
├── test-auth.js                  # Automated test suite for Auth & RBAC
└── test-vendors.js               # Automated test suite for Vendors API & scoping
```

---

## 🚀 Getting Started

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v18 or higher)
- [MongoDB](https://www.mongodb.com/) (Local instance or MongoDB Atlas cluster URI)

---

### 2. Installation

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Configure environment variables:
   Copy `.env.example` to `.env` and fill in your configuration:
   ```bash
   cp .env.example .env
   ```

   **Default `.env` values:**
   ```env
   PORT=5000
   MONGODB_URI=mongodb://127.0.0.1:27017/market_project
   JWT_SECRET=your_jwt_secret_key_here
   JWT_EXPIRES_IN=7d
   CLIENT_URL=http://localhost:5173
   NODE_ENV=development
   ```

---

### 3. Running the Server & Tests

- **Development Mode** (with hot-reloading via Nodemon):
  ```bash
  npm run dev
  ```

- **Production Mode**:
  ```bash
  npm start
  ```

- **Run Automated Auth & Vendor Tests**:
  ```bash
  npm test
  ```

The server will start listening at `http://localhost:5000`.

---

## 🔌 API Endpoints

### System
| Method | Route | Description |
|---|---|---|
| `GET` | `/api/health` | Health check endpoint |

### Authentication & Users (`/api/auth`)
| Method | Route | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Public | Register new user (`fullName`, `jobTitle`, `email`, `password`, `confirmPassword`, `role`) |
| `POST` | `/api/auth/login` | Public | Authenticate user & get JWT (`email`, `password`, `role`/`portal`) |
| `GET` | `/api/auth/me` | Protected | Get authenticated user safe profile (`Authorization: Bearer <token>`) |
| `GET` | `/api/auth/operator-test`| Operator | RBAC test route for `operator` role |
| `GET` | `/api/auth/vendor-test`  | Vendor | RBAC test route for `vendor` role |

### Vendors Management (`/api/vendors`)
*All vendor endpoints require `Authorization: Bearer <token>` and `role: "operator"`.*

| Method | Route | Description | Request Body / Query |
|---|---|---|---|
| `POST` | `/api/vendors` | Create new vendor (scoped to operator) | JSON (see schema below) |
| `GET` | `/api/vendors` | List vendors owned by logged-in operator | `?status=active`, `?search=term` |
| `GET` | `/api/vendors/:id` | Get single vendor details | None |
| `PUT` / `PATCH` | `/api/vendors/:id` | Update vendor record | Partial or full vendor JSON |
| `DELETE` | `/api/vendors/:id` | Delete vendor record (owner only) | None |
| `POST` | `/api/vendors/bulk-delete` | Bulk delete vendors | `{ "ids": ["id1", "id2"] }` |

#### Create Vendor Payload Example (`POST /api/vendors`)
```json
{
  "vendorName": "Titan Recovery Ltd.",
  "status": "active",
  "location": "Detroit, MI",
  "lastAudit": "2026-02-10",
  "complianceStatus": "compliant",
  "complianceLabel": "ISO 14001",
  "primaryMaterial": "Lead-Acid",
  "volumeTons": 1450
}
```

### Products / Marketplace (`/api/products`)
| Method | Route | Description | Request Body |
|---|---|---|---|
| `GET` | `/api/products` | Get all marketplace items | None |
| `GET` | `/api/products/:id` | Get single item by ID | None |
| `POST` | `/api/products` | Create a new item | JSON |
| `DELETE` | `/api/products/:id` | Remove an item by ID | None |
