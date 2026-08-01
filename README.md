# Food Express

---

## Project Description

The **Food Express** project is a comprehensive full-stack food delivery application designed to provide a seamless, modern ordering experience for users while offering powerful, automated management tools for administrators. Built with the MERN stack (MongoDB, Express, React, Node.js) and enhanced by real-time technologies, this platform goes beyond standard food delivery. 

By integrating real-time order tracking, a unique gamified rewards system (XP and Credits), and a collaborative "Squad Sustenance" cart, this project unveils a highly interactive platform. It bridges the gap between users and restaurants by prioritizing user engagement, improving operational efficiency, and providing administrators with data-driven tools to maximize customer loyalty and revenue.

## 🔗 Core Objectives & Features

Food Express operates to serve both customers and administrators, solving key operational and engagement challenges through several innovative features:

* **Gamified Rewards System (XP & Ranks):** To increase user retention, the app implements a tiered ranking system (e.g., Cadet). Users earn XP for their orders, which can be converted into Credits to apply as discounts on future purchases.
* **Squad Sustenance (Group Cart):** An innovative collaborative feature allowing users to generate shareable links. Friends and colleagues can join the same cart, adding their own items to a single group order, simplifying payment and delivery for groups.
* **Seamless Ordering & Real-Time Tracking:** Users receive instant, live updates on their order status. The integration of WebSockets (Socket.io) and interactive maps (Leaflet) ensures customers always know exactly where their food is.
* **Advanced Admin Controls & Automation:** Administrators are equipped with robust tools to manage the platform. This includes automated marketing campaigns via Node-cron, custom discount coupon generation, and targeted push notifications powered by Firebase Cloud Messaging (FCM) to keep users engaged.
* **Modern, Responsive UI/UX:** Built with Vite and Framer Motion, the application delivers fluid micro-interactions, beautiful animations (Lottie-React), and a Progressive Web App (PWA) experience that allows users to install the app directly on their mobile devices.

---

## 💻 Technologies Used

### Frontend
* **React 19 & Vite:** For a blazing fast, modern, and optimized user interface.
* **Framer Motion & Lottie-React:** For fluid transitions and engaging animations.
* **Leaflet & React-Leaflet:** For interactive maps and location tracking.
* **Recharts:** For comprehensive data visualization in the admin dashboard.
* **Vite PWA:** To provide an installable, app-like mobile experience.

### Backend
* **Node.js & Express.js:** Robust server framework for handling RESTful APIs.
* **MongoDB (Mongoose):** NoSQL database for flexible data modeling of users, orders, and products.
* **Socket.io:** WebSockets for pushing real-time order updates to clients.
* **Firebase Admin SDK:** For sending reliable push notifications (FCM).
* **Node-cron & Nodemailer:** For running scheduled background jobs and sending transactional emails.

---

## 📸 Screenshots

*(Ensure your screenshots are uploaded to a `screenshots` folder in this repository for them to display below)*

### 1. Home / Menu Screen
![Home Screen](screensorts/home.png.png)

### 2. User Dashboard
![User Dashboard](screensorts/account.png.png)

### 3. Cart & Squad Sustenance
![Cart Screen](screensorts/cart.png.png)

### 4. Checkout & Rewards
![Checkout Screen](screensorts/payment.png.png)
