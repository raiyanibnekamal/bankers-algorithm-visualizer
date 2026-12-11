# Banker's Algorithm Visualizer

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Open%20Visualizer-4f46e5?style=for-the-badge)](https://raiyanibnekamal.github.io/bankers-algorithm-visualizer/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev/)
![Course Project](https://img.shields.io/badge/Course-CSE--204%20Operating%20Systems%20Lab-0f766e)

An interactive, bilingual learning tool for understanding Banker's Algorithm, deadlock avoidance, resource requests, deadlock detection, and recovery.

- **🌐 Live Demo:** [raiyanibnekamal.github.io/bankers-algorithm-visualizer](https://raiyanibnekamal.github.io/bankers-algorithm-visualizer/)
- **⚡ Tech Stack:** React 19, TypeScript, Vite, Tailwind CSS 4, and Lucide React.
- **📚 Course Project:** CSE-204 Operating Systems Lab, University of Frontier Technology, Bangladesh.
- **🌏 Languages:** English and বাংলা.

---

## 📑 Table of Contents

- [Project Overview](#-project-overview)
- [Features](#-features)
  - [Banker's Safety Algorithm](#bankers-safety-algorithm)
  - [Deadlock Detection and Recovery](#deadlock-detection-and-recovery)
  - [Interactive Quiz](#interactive-quiz)
  - [Lab and Learning Tools](#lab-and-learning-tools)
- [Getting Started](#-getting-started)
- [How to Use](#-how-to-use)
- [Technology](#-technology)
- [Project Structure](#-project-structure)
- [Available Scripts](#-available-scripts)
- [Deployment](#-deployment)
- [Author](#-author)

---

## 🎯 Project Overview

The Banker's Algorithm Visualizer turns core operating-systems concepts into hands-on simulations. Create or edit process/resource states, follow algorithm steps, and see how resource allocation affects safety and deadlock.

Use the **Avoidance**, **Detection**, and **Quiz** modes to learn at your own pace. The interface, simulation steps, and quiz feedback are available in both English and Bangla.

## ✨ Features

### Banker's Safety Algorithm

- Edit Allocation, Max, and Available values; Need is calculated automatically.
- Run the safety algorithm step by step, play or pause it, adjust playback speed, or reveal all steps.
- Review safe sequences, unsafe states, and blocked processes with color-coded indicators.
- Test resource requests and see whether they are granted, denied as unsafe, exceed a process's remaining claim, or must wait for unavailable resources.
- Explore textbook-safe and unsafe example states.

### Deadlock Detection and Recovery

- Run deadlock detection with Allocation, Request, and Available matrices.
- Follow the Work vector and process-completion steps.
- Explore a Wait-for Graph with highlighted deadlock cycles and a Resource Allocation Graph showing resource instances and allocation/request counts.
- Recover by terminating a selected deadlocked process or preempting its resources and rolling it back; then run detection again.

### Interactive Quiz

- Generate a four-process, three-resource state with Need hidden for you to calculate.
- Build a safe sequence, undo a selection, and submit any valid sequence.
- Get process-specific feedback when a sequence cannot proceed, or identify a state with no safe sequence.
- Track your score and generate another question at any time.

### Lab and Learning Tools

- Switch between **English and বাংলা** for the interface, simulation steps, and quiz feedback.
- Resize simulations to **2–6 processes** and **2–4 resource types** while retaining values where possible.
- Choose OS, Cloud, and Bank domain modes, with scenario-specific process names and resource labels.
- Copy simulation results, review theory and viva questions, copy the included C implementation, and print or save a report as PDF.

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 20.19+ (or 22.12+)
- npm

### Run Locally

```bash
git clone https://github.com/raiyanibnekamal/bankers-algorithm-visualizer.git
cd bankers-algorithm-visualizer
npm ci
npm run dev
```

Open the local URL printed by Vite.

## 🧭 How to Use

1. Choose **Avoidance**, **Detection**, or **Quiz**.
2. Set the process and resource counts, or load an example state.
3. Edit the matrix values and step through the algorithm. Use **Play**, **Pause**, **Show All**, and the speed controls to change how the calculation is presented.
4. In Detection mode, inspect both graphs and use the recovery controls when a deadlock is found.
5. Switch languages, copy results for a lab report, or print the page to PDF.

## 🧰 Technology

- React 19
- TypeScript
- Vite
- Tailwind CSS 4
- Lucide React

## 🗂️ Project Structure

```text
.
├── public/                 # Static assets and icons
├── src/
│   ├── assets/             # Application images and assets
│   ├── App.tsx             # Main visualizer application
│   ├── App.css             # Application styles
│   ├── index.css           # Global styles
│   └── main.tsx            # Application entry point
├── .github/workflows/      # GitHub Pages deployment workflow
├── index.html
├── package.json
└── vite.config.ts
```

## 📜 Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Vite development server. |
| `npm run lint` | Run Oxlint on the project. |
| `npm run build` | Type-check and create a production build. |
| `npm run preview` | Preview the production build locally. |

## 🌐 Deployment

GitHub Actions builds the application and publishes it to GitHub Pages whenever changes are pushed to `main`. The workflow is defined in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

## 👤 Author

**MD RAIYAN IBNE KAMAL** · [GitHub](https://github.com/raiyanibnekamal)

University of Frontier Technology, Bangladesh · CSE-204 Operating Systems Lab
