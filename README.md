# Scrap Marketplace - Backend API

RESTful API backend for the Scrap Marketplace platform built with **Node.js**, **Express**, and **MongoDB** (Mongoose).

---

## 🛠️ Tech Stack

- **Runtime**: Node.js (ES Modules)
- **Framework**: Express.js
- **Database**: MongoDB with Mongoose ODM
- **Environment**: Dotenv
- **Cross-Origin Handling**: CORS
- **Dev Tooling**: Nodemon

---

## 📁 Project Structure

```text
backend/
├── src/
│   ├── config/
│   │   └── db.js              # MongoDB database connection
│   ├── controllers/
│   │   └── productController.js # Route handler logic (CRUD)
│   ├── middleware/
│   │   └── errorHandler.js   # Global error handling middleware
│   ├── models/
│   │   └── Product.js         # Mongoose schema for scrap/marketplace items
│   ├── routes/
│   │   └── productRoutes.js   # Express API routes
│   └── server.js              # Server entry point & middleware setup
├── .env.example               # Template for environment variables
├── .gitignore                 # Files/directories excluded from Git
└── package.json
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
   MONGO_URI=mongodb://127.0.0.1:27017/market_project
   CLIENT_URL=http://localhost:5173
   ```

---

### 3. Running the Server

- **Development Mode** (with hot-reloading via Nodemon):
  ```bash
  npm run dev
  ```

- **Production Mode**:
  ```bash
  npm start
  ```

The server will start listening at `http://localhost:5000`.

---

## 🔌 API Endpoints

### System
| Method | Route | Description |
|---|---|---|
| `GET` | `/api/health` | Health check endpoint |

### Products / Marketplace
| Method | Route | Description | Request Body |
|---|---|---|---|
| `GET` | `/api/products` | Get all marketplace items | None |
| `GET` | `/api/products/:id` | Get single item by ID | None |
| `POST` | `/api/products` | Create a new item | JSON (see schema below) |
| `DELETE` | `/api/products/:id` | Remove an item by ID | None |

#### Sample Create Product Payload (`POST /api/products`)
```json
{
  "name": "Copper Scrap Wire (Grade A)",
  "description": "Clean, unalloyed copper scrap wire ready for recycling.",
  "price": 4.50,
  "category": "Metals",
  "inStock": true,
  "imageUrl": "https://example.com/copper.jpg"
}
```
