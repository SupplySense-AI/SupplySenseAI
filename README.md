# SupplySense AI — Intelligent Inventory & Supply Chain Platform

A real-time React.js + Vite + Tailwind CSS web application for inventory management, product & category administration, supplier sourcing comparison, stock movement tracking, CSV/Excel sales data import, **Sales Data Preparation**, and **AI Demand Forecasting**.

---

## Table of Contents
1. [System Credentials (All Roles)](#1-system-credentials-all-roles)
2. [How to Clone / Download from GitHub to Your PC/Laptop](#2-how-to-clone--download-from-github-to-your-pclaptop)
3. [How to Open and Run in Visual Studio Code (VS Code)](#3-how-to-open-and-run-in-visual-studio-code-vs-code)
4. [Running Automated Tests & Production Build](#4-running-automated-tests--production-build)
5. [Implemented Features & Sprint Updates](#5-implemented-features--sprint-updates)

---
test 

## 1. System Credentials (All Roles)

Enter the email and password manually on the **Portal Login** screen.

| Role | Name | Email | Password | Permissions Summary |
| :--- | :--- | :--- | :--- | :--- |
| **Administrator** | M. Abubakar | `admin@supplysense.ai` | `Password@123` | Full access: manage users & roles, products, categories, suppliers, inventory, stock movements, sales imports, data preparation, and demand forecasts |
| **Inventory Manager** | Ms Laiba | `inventory@supplysense.ai` | `Password@123` | Manage products & categories, manage inventory allocations (reserved/incoming), record stock receipts/dispatches/adjustments, prepare sales data, and view demand forecasts |
| **Purchasing Officer** | Noor-ul-ain Iqbal | `purchasing@supplysense.ai` | `Password@123` | Create, edit, and activate/deactivate suppliers; link suppliers to products with unit cost, lead time, and MOQ; view demand forecasts |
| **Data Import User** | Iqra Shahzad | `salesdata@supplysense.ai` | `Password@123` | Upload `.csv` / `.xlsx` / `.xls` sales files, inspect validation previews, detect duplicates, clean & approve sales data in Data Preparation, and view demand forecasts |

> **Tip:** Administrators can create additional users or reassign roles anytime under **Settings & Access → Users & Role Permissions → Add team member**.

---

## 2. How to Clone / Download from GitHub to Your PC/Laptop

### Prerequisites
Make sure you have the following installed on your PC/Laptop:
- **Node.js (v18 or higher, LTS recommended)** — includes `npm`: [https://nodejs.org/](https://nodejs.org/)
- **Git**: [https://git-scm.com/downloads](https://git-scm.com/downloads)
- **Visual Studio Code (VS Code)**: [https://code.visualstudio.com/](https://code.visualstudio.com/)

### Option A: Clone Using Git (Recommended)
1. Open **Command Prompt**, **PowerShell**, or **Terminal** on your PC/Laptop.
2. Navigate to the folder where you want to store the project (for example, `Desktop`):
   ```bash
   cd Desktop
   ```
3. Clone the repository:
   ```bash
   git clone https://github.com/muhammadAbubakar390/SupplySenseAI.git
   ```
4. Move into the project folder:
   ```bash
   cd SupplySenseAI
   ```

### Option B: Download as ZIP
1. Open [https://github.com/muhammadAbubakar390/SupplySenseAI](https://github.com/muhammadAbubakar390/SupplySenseAI) in your browser.
2. Click the green **Code** button → **Download ZIP**.
3. Extract the ZIP folder to your PC/Laptop (e.g., `Desktop\SupplySenseAI`).

---

## 3. How to Open and Run in Visual Studio Code (VS Code)

1. **Open the Project in VS Code**:
   - Launch **VS Code**.
   - Click **File → Open Folder...** and select the `SupplySenseAI` folder (or run `code .` from inside the `SupplySenseAI` directory in terminal).
2. **Open the Integrated Terminal in VS Code**:
   - Press ``Ctrl + ` `` (backtick) or go to **Terminal → New Terminal** from the top menu.
3. **Navigate to the Frontend Folder**:
   ```bash
   cd frontend
   ```
4. **Install Project Dependencies** *(only needed the first time)*:
   ```bash
   npm install
   ```
5. **Start the Development Server**:
   ```bash
   npm run dev
   ```
6. **Open in Browser**:
   - Vite will print a local URL in the terminal, usually:
     `http://localhost:5173/`
   - Hold `Ctrl` and click the link in the VS Code terminal (or copy-paste it into Chrome/Edge) to open **SupplySense AI**.
   - Log in manually using any of the credentials listed in [Section 1](#1-system-credentials-all-roles).

---

## 4. Running Automated Tests & Production Build

Inside the `frontend` directory in VS Code terminal:

- **Run Automated Tests (Vitest — Sprint 1 & Sprint 2 Suites)**:
  ```bash
  npm test
  ```
- **Build for Production**:
  ```bash
  npm run build
  ```
- **Preview Production Build Locally**:
  ```bash
  npm run preview
  ```

---

## 5. Implemented Features & Sprint Updates

### Core Platform & Inventory Operations (Sprint 1)
- **Authentication & Role-Based Access Control (RBAC)**: Manual email/password login, account registration, secure logout with token invalidation, user profile management, and Admin user/role management.
- **Dashboard**: Real-time KPI summary cards, imported sales performance chart, category inventory distribution, top-selling products, operational insights linking directly to Data Preparation and Demand Forecasting, and CSV snapshot export.
- **Products & Categories**: Full product catalogue CRUD, SKU uniqueness & pricing validation, custom categories, search, and category/status filtering.
- **Supplier Management & Product Linking**: Supplier directory with activate/deactivate controls, plus multi-supplier product linking comparing unit cost, lead time (days), minimum order quantity (MOQ), and preferred vendor status.
- **Inventory & Stock Movements**: Separate tracking of On-Hand, Reserved, Incoming, Available (`On-Hand − Reserved`), and Projected stock; stock receipts, dispatches, and cycle-count adjustments with strict negative-stock and reserved-stock protection.
- **Sales Data Import**: Drag-and-drop `.csv`, `.xlsx`, and `.xls` upload with file-format checks, required-column validation (`date`, `sku`, `quantity`, `unit_price`), row-level validation preview, intra-file and existing-record duplicate detection, **Send to Data Preparation** workflow, and downloadable CSV/Excel templates.

### AI-Powered Inventory Intelligence (Sprint 2)
- **Sales Data Preparation (`Data Preparation` page)**:
  - Automated missing-value detection highlighting affected row and column cells.
  - Validation of invalid quantities, prices, and date strings with inline **Edit & Revalidate** controls.
  - Product SKU mapping flagging unknown identifiers for quick dropdown mapping to catalogue SKUs.
  - One-click **Standardize Dates** (`YYYY-MM-DD`) and **Standardize Names & Categories** against approved catalogue values.
  - Abnormal sales spike detection flagging outlier quantities and price deviations, with options to edit or approve verified spikes.
  - Duplicate record review with remove/retain controls, downloadable **Sales Data Quality Report** (`.csv`), and **Approve AI-Ready** gating so only validated and approved records enter AI forecasting.
- **AI Demand Forecasting (`Demand Forecasting` page)**:
  - Product-level demand predictions grounded strictly in cleaned AI-ready sales records, with clear data-requirement/unsupported-product checks.
  - Selectable forecast horizons (**7**, **14**, **30**, and **90 Days**) with dynamic updates.
  - **Actual vs Predicted Demand** chart comparing historical sales with predicted daily demand, 95% confidence interval ranges, and error metrics (`MAPE`, `RMSE`, `MAE`).
  - **Compare Products** mode for side-by-side demand, daily velocity, projected revenue, growth %, and confidence comparison across multiple SKUs.
  - **AI Forecast Explanation** panel detailing weighted feature contributions (`Baseline Historical Demand`, `Recent Velocity Shift`, `Trend Trajectory`, `Weekday Seasonality`) and uncertainty levels.
  - **Automatic Forecast Update Detection**: Monitors approved sales records and prompts to **Update Forecasts (New Data)** whenever new cleaned sales data arrives, displaying previous vs updated unit deltas and CSV export.


Iqra+Noor+Laiba
