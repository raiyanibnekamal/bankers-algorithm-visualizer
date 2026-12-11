# Banker's Algorithm Visualizer

[![Live Demo](https://img.shields.io/badge/Live%20Demo-Open%20Visualizer-4f46e5?style=for-the-badge)](https://raiyanibnekamal.github.io/bankers-algorithm-visualizer/)
[![Course Project](https://img.shields.io/badge/Course-CSE--204%20Operating%20Systems%20Lab-0f766e?style=for-the-badge)](https://diu.ac/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)](https://vite.dev/)

An interactive learning tool for exploring Banker's Algorithm, deadlock avoidance, resource requests, and deadlock detection and recovery.

> **Operating Systems course lab project** — CSE-204, Dhaka International University.

## Live Demo

**[Open the Banker's Algorithm Visualizer](https://raiyanibnekamal.github.io/bankers-algorithm-visualizer/)**

## Features

### Avoidance — Banker's Safety Algorithm

- Edit Allocation, Max, and Available values; Need is calculated automatically.
- Run the safety algorithm one step at a time, play or pause it, adjust playback speed, or reveal all steps.
- Review safe sequences, unsafe states, and blocked processes with color-coded process indicators.
- Test resource requests and inspect whether each request is granted, denied as unsafe, exceeds the process's remaining claim, or must wait for unavailable resources.
- Explore textbook-safe and unsafe example states.

### Detection and Recovery

- Run deadlock detection with Allocation, Request, and Available matrices.
- Follow the detector's work vector and process-completion steps.
- Explore a Wait-for Graph with curved edges and highlighted deadlock cycles, plus a Resource Allocation Graph showing total resource instances and allocation/request counts.
- Recover by terminating a selected deadlocked process or preempting its resources and rolling it back; detection updates after recovery.

### Interactive Quiz

- Generate a four-process, three-resource state with Need hidden for you to calculate.
- Build a safe sequence, undo a selection, and submit any valid sequence.
- Get process-specific feedback when a sequence cannot proceed, or identify a state with no safe sequence.
- Track your score and generate another question at any time.

### Lab and learning tools

- Switch between **English and বাংলা** for the interface, simulation steps, and quiz feedback.
- Resize the simulation to **2–6 processes** and **2–4 resource types** while retaining values where possible.
- Use OS, Cloud, and Bank domain modes, with process names and resource labels suited to each scenario.
- Copy simulation results, review theory and viva questions, copy the included C implementation, and print or save a report as PDF.

## Getting Started

### Requirements

- Node.js 20.19+ (or 22.12+)
- npm

### Run locally

```bash
git clone https://github.com/raiyanibnekamal/bankers-algorithm-visualizer.git
cd bankers-algorithm-visualizer
npm ci
npm run dev
```

Open the local URL printed by Vite.

### Verify a production build

```bash
npm run lint
npm run build
npm run preview
```

## How to Use

1. Choose **Avoidance**, **Detection**, or **Quiz**.
2. Set the process and resource counts, or load an example state.
3. Edit the matrix values and step through the algorithm; use **Play**, **Pause**, **Show All**, and the speed controls to change how the calculation is presented.
4. In Detection, inspect both graphs and use the recovery controls when a deadlock is found.
5. Use the language toggle, copy the result for a lab report, or print the page to PDF.

## Technology

- React 19
- TypeScript
- Vite
- Tailwind CSS 4
- Lucide React

## Deployment

GitHub Actions builds the application and publishes it to GitHub Pages whenever changes are pushed to `main`. The deployment workflow is in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

## Author

**MD Raiyan Ibne Kamal** · [GitHub](https://github.com/raiyanibnekamal)

Dhaka International University · CSE-204 Operating Systems Lab
