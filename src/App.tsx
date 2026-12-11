import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  Cpu,
  Landmark,
  Terminal,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Edit3,
  Check,
  ListTree,
  ArrowRight,
  Send,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';

// --- Types ---
type ModeKey = 'os' | 'cloud' | 'bank';
type Vector = number[];
type LabTab = 'avoidance' | 'detection' | 'quiz';
type Language = 'en' | 'bn';

interface ProcessRow {
  id: string;
  allocation: Vector;
  max: Vector;
}

interface ResourceMeta {
  short: string;
  label: string;
  unit: string;
}

interface ModeConfig {
  name: string;
  entityLabel: string;
  resources: ResourceMeta[];
  processAliases: Record<string, string>;
}

interface SimulationStep {
  type: 'init' | 'check_pass' | 'check_fail' | 'release' | 'complete_safe' | 'complete_unsafe';
  processIndex: number | null;
  work: Vector;
  delta: Vector | null;
  finished: boolean[];
  sequence: string[];
  failingResources: number[];
  message: string;
  detail: string;
}

interface RequestStepResult {
  stepNumber: number;
  title: string;
  status: 'pass' | 'fail' | 'info' | 'skipped';
  detail: string;
}

interface RequestTestResult {
  processIndex: number;
  processId: string;
  request: Vector;
  verdict: 'GRANTED' | 'DENIED_UNSAFE' | 'DENIED_NEED' | 'DENIED_AVAIL';
  verdictTitle: string;
  verdictReason: string;
  steps: RequestStepResult[];
  safeSequence: string[] | null;
  newAvailable: Vector | null;
  newProcesses: ProcessRow[] | null;
}

// --- Constants & Slide 6 Textbook Preset ---
const SLIDE_6_PROCESSES: ProcessRow[] = [
  { id: 'P0', allocation: [0, 1, 0], max: [7, 5, 3] },
  { id: 'P1', allocation: [2, 0, 0], max: [3, 2, 2] },
  { id: 'P2', allocation: [3, 0, 2], max: [9, 0, 2] },
  { id: 'P3', allocation: [2, 1, 1], max: [2, 2, 2] },
  { id: 'P4', allocation: [0, 0, 2], max: [4, 3, 3] },
];

const SLIDE_6_AVAILABLE: Vector = [3, 3, 2];

const UNSAFE_DEMO_PROCESSES: ProcessRow[] = [
  { id: 'P0', allocation: [0, 1, 0], max: [7, 5, 3] },
  { id: 'P1', allocation: [2, 0, 0], max: [3, 2, 2] },
  { id: 'P2', allocation: [3, 0, 2], max: [9, 0, 2] },
  { id: 'P3', allocation: [2, 1, 1], max: [2, 2, 2] },
  { id: 'P4', allocation: [3, 3, 3], max: [4, 3, 3] },
];

const UNSAFE_DEMO_AVAILABLE: Vector = [0, 0, 1];

const MODE_CONFIGS: Record<ModeKey, ModeConfig> = {
  os: {
    name: 'OS Mode',
    entityLabel: 'Process',
    resources: [
      { short: 'A', label: 'Resource A', unit: 'instances' },
      { short: 'B', label: 'Resource B', unit: 'instances' },
      { short: 'C', label: 'Resource C', unit: 'instances' },
    ],
    processAliases: {
      P0: 'Kernel Task',
      P1: 'Compiler',
      P2: 'Browser',
      P3: 'File Sync',
      P4: 'Audio Daemon',
      P5: 'Indexer',
    },
  },
  cloud: {
    name: 'Cloud Mode',
    entityLabel: 'Service',
    resources: [
      { short: 'CPU', label: 'CPU Cores', unit: 'vCPU' },
      { short: 'RAM', label: 'Memory', unit: 'GB' },
      { short: 'GPU', label: 'GPU Units', unit: 'cards' },
    ],
    processAliases: {
      P0: 'API Gateway',
      P1: 'ML Inference',
      P2: 'ETL Pipeline',
      P3: 'Auth Service',
      P4: 'Video Render',
      P5: 'Log Worker',
    },
  },
  bank: {
    name: 'Bank Mode',
    entityLabel: 'Client',
    resources: [
      { short: 'Cash', label: 'Liquid Cash', unit: '$M' },
      { short: 'Credit', label: 'Credit Line', unit: '$M' },
      { short: 'Bond', label: 'Reserve Bonds', unit: '$M' },
    ],
    processAliases: {
      P0: 'Apex Corp',
      P1: 'Nova Retail',
      P2: 'Delta Energy',
      P3: 'Metro Tech',
      P4: 'Orion Logistics',
      P5: 'Crest Builders',
    },
  },
};

const PROCESS_COLORS = ['#2563eb', '#0d9488', '#7c3aed', '#eab308', '#ec4899', '#16a34a'];
const processColor = (processId: string) => PROCESS_COLORS[Number(processId.slice(1))] || PROCESS_COLORS[0];

// --- Pure Banker's Algorithm Functions ---
function computeNeed(proc: ProcessRow): Vector {
  return proc.max.map((value, index) => Math.max(0, value - proc.allocation[index]));
}

function formatVec(v: Vector): string {
  return `(${v.join(', ')})`;
}

function cloneProcesses(procs: ProcessRow[]): ProcessRow[] {
  return procs.map((p) => ({
    id: p.id,
    allocation: [...p.allocation],
    max: [...p.max],
  }));
}

function buildSafetySteps(
  processes: ProcessRow[],
  available: Vector,
  forcedOrder?: string[]
): SimulationStep[] {
  const n = processes.length;
  const needs = processes.map(computeNeed);
  const work: Vector = [...available];
  const finished = new Array<boolean>(n).fill(false);
  const sequence: string[] = [];
  const steps: SimulationStep[] = [];

  steps.push({
    type: 'init',
    processIndex: null,
    work: [...work],
    delta: null,
    finished: [...finished],
    sequence: [],
    failingResources: [],
    message: `Initialized Work = Available ${formatVec(work)}`,
    detail: forcedOrder
      ? `Following selected safe sequence: ${forcedOrder.join(' → ')}`
      : 'Ready to scan processes in order to find a safe execution sequence.',
  });

  if (forcedOrder && forcedOrder.length === n) {
    for (const pid of forcedOrder) {
      const idx = processes.findIndex((p) => p.id === pid);
      if (idx === -1) continue;
      const need = needs[idx];
      const failing: number[] = [];
      for (let r = 0; r < work.length; r++) {
        if (need[r] > work[r]) failing.push(r);
      }
      if (failing.length === 0) {
        steps.push({
          type: 'check_pass',
          processIndex: idx,
          work: [...work],
          delta: null,
          finished: [...finished],
          sequence: [...sequence],
          failingResources: [],
          message: `Checking ${pid}: Need ${formatVec(need)} ≤ Work ${formatVec(work)}`,
          detail: `${pid} can safely acquire all remaining resources and complete.`,
        });
        const alloc = processes[idx].allocation;
        for (let r = 0; r < work.length; r++) work[r] += alloc[r];
        finished[idx] = true;
        sequence.push(pid);
        steps.push({
          type: 'release',
          processIndex: idx,
          work: [...work],
          delta: [...alloc],
          finished: [...finished],
          sequence: [...sequence],
          failingResources: [],
          message: `${pid} finished & released Allocation ${formatVec(alloc)}`,
          detail: `Work increased to ${formatVec(work)}. Sequence so far: ${sequence.join(' → ')}`,
        });
      }
    }
  } else {
    let madeProgress = true;
    while (madeProgress && sequence.length < n) {
      madeProgress = false;
      for (let i = 0; i < n; i++) {
        if (finished[i]) continue;
        const need = needs[i];
        const failing: number[] = [];
        for (let r = 0; r < work.length; r++) {
          if (need[r] > work[r]) failing.push(r);
        }

        if (failing.length === 0) {
          steps.push({
            type: 'check_pass',
            processIndex: i,
            work: [...work],
            delta: null,
            finished: [...finished],
            sequence: [...sequence],
            failingResources: [],
            message: `Checking ${processes[i].id}: Need ${formatVec(need)} ≤ Work ${formatVec(work)}`,
            detail: `Condition satisfied! ${processes[i].id} can execute to completion.`,
          });

          const alloc = processes[i].allocation;
          for (let r = 0; r < work.length; r++) work[r] += alloc[r];
          finished[i] = true;
          sequence.push(processes[i].id);
          madeProgress = true;

          steps.push({
            type: 'release',
            processIndex: i,
            work: [...work],
            delta: [...alloc],
            finished: [...finished],
            sequence: [...sequence],
            failingResources: [],
            message: `${processes[i].id} completed & released ${formatVec(alloc)}`,
            detail: `Available pool updated to Work = ${formatVec(work)}.`,
          });
        } else {
          steps.push({
            type: 'check_fail',
            processIndex: i,
            work: [...work],
            delta: null,
            finished: [...finished],
            sequence: [...sequence],
            failingResources: failing,
            message: `Checking ${processes[i].id}: Need ${formatVec(need)} > Work ${formatVec(work)}`,
            detail: `Insufficient resources — ${processes[i].id} must wait for earlier processes to release resources.`,
          });
        }
      }
    }
  }

  if (sequence.length === n) {
    steps.push({
      type: 'complete_safe',
      processIndex: null,
      work: [...work],
      delta: null,
      finished: [...finished],
      sequence: [...sequence],
      failingResources: [],
      message: `System is in a SAFE State!`,
      detail: `All ${n} processes completed cleanly. Safe sequence: ${sequence.join(' → ')}`,
    });
  } else {
    const stuck = processes.filter((_, idx) => !finished[idx]).map((p) => p.id);
    steps.push({
      type: 'complete_unsafe',
      processIndex: null,
      work: [...work],
      delta: null,
      finished: [...finished],
      sequence: [...sequence],
      failingResources: [],
      message: `UNSAFE State Detected (Deadlock Risk!)`,
      detail: `No remaining process can satisfy Need ≤ Work ${formatVec(work)}. Blocked: ${stuck.join(', ')}.`,
    });
  }

  return steps;
}

function findAllSafeSequences(
  processes: ProcessRow[],
  available: Vector,
  limit = 200
): { sequences: string[][]; capped: boolean } {
  const n = processes.length;
  const needs = processes.map(computeNeed);
  const results: string[][] = [];
  let capped = false;

  const finished = new Array<boolean>(n).fill(false);
  const currentSeq: string[] = [];

  function dfs(work: Vector) {
    if (results.length >= limit) {
      capped = true;
      return;
    }
    if (currentSeq.length === n) {
      results.push([...currentSeq]);
      return;
    }
    for (let i = 0; i < n; i++) {
      if (finished[i]) continue;
      const need = needs[i];
      if (need.every((value, resource) => value <= work[resource])) {
        finished[i] = true;
        currentSeq.push(processes[i].id);
        const nextWork = work.map((value, resource) => value + processes[i].allocation[resource]);
        dfs(nextWork);
        currentSeq.pop();
        finished[i] = false;
        if (capped) return;
      }
    }
  }

  dfs([...available]);
  return { sequences: results, capped };
}

function runQuickSafetyCheck(
  processes: ProcessRow[],
  available: Vector
): { isSafe: boolean; sequence: string[]; blocked: string[] } {
  const n = processes.length;
  const needs = processes.map(computeNeed);
  const work: Vector = [...available];
  const finished = new Array<boolean>(n).fill(false);
  const sequence: string[] = [];

  let progress = true;
  while (progress && sequence.length < n) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (finished[i]) continue;
      const need = needs[i];
      if (need.every((value, resource) => value <= work[resource])) {
        for (let resource = 0; resource < work.length; resource++) {
          work[resource] += processes[i].allocation[resource];
        }
        finished[i] = true;
        sequence.push(processes[i].id);
        progress = true;
      }
    }
  }

  const blocked = processes.filter((_, i) => !finished[i]).map((p) => p.id);
  return { isSafe: sequence.length === n, sequence, blocked };
}

function evaluateResourceRequest(
  processes: ProcessRow[],
  available: Vector,
  processIndex: number,
  request: Vector
): RequestTestResult {
  const proc = processes[processIndex];
  const need = computeNeed(proc);
  const steps: RequestStepResult[] = [];

  // Step 1: Request <= Need
  const needOk = request.every((value, resource) => value <= need[resource]);
  steps.push({
    stepNumber: 1,
    title: `Check Request ≤ Need (${proc.id})`,
    status: needOk ? 'pass' : 'fail',
    detail: needOk
      ? `${formatVec(request)} ≤ ${formatVec(need)} — Request is within declared maximum claim.`
      : `${formatVec(request)} > ${formatVec(need)} — Error! Process exceeded its declared Max claim.`,
  });

  if (!needOk) {
    steps.push(
      { stepNumber: 2, title: 'Check Request ≤ Available', status: 'skipped', detail: 'Skipped after Step 1 failure.' },
      { stepNumber: 3, title: 'Pretend Resource Allocation', status: 'skipped', detail: 'Not executed.' },
      { stepNumber: 4, title: 'Run Safety Algorithm', status: 'skipped', detail: 'Not executed.' },
      { stepNumber: 5, title: 'Final Decision', status: 'fail', detail: 'Request rejected immediately due to invalid claim.' }
    );
    return {
      processIndex,
      processId: proc.id,
      request,
      verdict: 'DENIED_NEED',
      verdictTitle: 'DENIED (Exceeds Max Claim)',
      verdictReason: `${proc.id} requested ${formatVec(request)}, which exceeds its remaining Need ${formatVec(need)}.`,
      steps,
      safeSequence: null,
      newAvailable: null,
      newProcesses: null,
    };
  }

  // Step 2: Request <= Available
  const availOk = request.every((value, resource) => value <= available[resource]);
  steps.push({
    stepNumber: 2,
    title: 'Check Request ≤ Available',
    status: availOk ? 'pass' : 'fail',
    detail: availOk
      ? `${formatVec(request)} ≤ ${formatVec(available)} — Enough free resources are currently available.`
      : `${formatVec(request)} > ${formatVec(available)} — Resources not currently available; ${proc.id} must wait.`,
  });

  if (!availOk) {
    steps.push(
      { stepNumber: 3, title: 'Pretend Resource Allocation', status: 'skipped', detail: 'Skipped because resources are unavailable.' },
      { stepNumber: 4, title: 'Run Safety Algorithm', status: 'skipped', detail: 'Not executed.' },
      { stepNumber: 5, title: 'Final Decision', status: 'fail', detail: `${proc.id} must wait until enough resources are freed.` }
    );
    return {
      processIndex,
      processId: proc.id,
      request,
      verdict: 'DENIED_AVAIL',
      verdictTitle: 'DENIED (Must Wait)',
      verdictReason: `Available pool ${formatVec(available)} cannot satisfy ${proc.id}'s request ${formatVec(request)} right now.`,
      steps,
      safeSequence: null,
      newAvailable: null,
      newProcesses: null,
    };
  }

  // Step 3: Pretend Allocation
  const nextAvailable = available.map((value, resource) => value - request[resource]);
  const nextProcesses = cloneProcesses(processes);
  nextProcesses[processIndex].allocation = proc.allocation.map((value, resource) => value + request[resource]);
  const nextNeed = computeNeed(nextProcesses[processIndex]);

  steps.push({
    stepNumber: 3,
    title: 'Pretend Resource Allocation',
    status: 'info',
    detail: `Tentative Available = ${formatVec(nextAvailable)}, ${proc.id} Alloc = ${formatVec(nextProcesses[processIndex].allocation)}, ${proc.id} Need = ${formatVec(nextNeed)}.`,
  });

  // Step 4: Safety Check
  const safety = runQuickSafetyCheck(nextProcesses, nextAvailable);
  steps.push({
    stepNumber: 4,
    title: 'Run Safety Algorithm on Tentative State',
    status: safety.isSafe ? 'pass' : 'fail',
    detail: safety.isSafe
      ? `Safe sequence found: ${safety.sequence.join(' → ')}`
      : `No safe sequence exists! Blocked processes: ${safety.blocked.join(', ')}.`,
  });

  // Step 5: Commit or Rollback
  if (safety.isSafe) {
    steps.push({
      stepNumber: 5,
      title: 'Final Decision — Grant & Commit',
      status: 'pass',
      detail: `Tentative state is SAFE. Request can be granted without deadlock risk.`,
    });
    return {
      processIndex,
      processId: proc.id,
      request,
      verdict: 'GRANTED',
      verdictTitle: 'GRANTED (Safe State)',
      verdictReason: `Granting ${formatVec(request)} to ${proc.id} keeps the system safe via ${safety.sequence.join(' → ')}.`,
      steps,
      safeSequence: safety.sequence,
      newAvailable: nextAvailable,
      newProcesses: nextProcesses,
    };
  } else {
    steps.push({
      stepNumber: 5,
      title: 'Final Decision — Deny & Rollback',
      status: 'fail',
      detail: `Tentative state is UNSAFE. Allocation rolled back to Available ${formatVec(available)} to prevent deadlock.`,
    });
    return {
      processIndex,
      processId: proc.id,
      request,
      verdict: 'DENIED_UNSAFE',
      verdictTitle: 'DENIED (Unsafe / Deadlock Risk)',
      verdictReason: `Granting ${formatVec(request)} to ${proc.id} leaves Available ${formatVec(nextAvailable)}, stranding ${safety.blocked.join(', ')}. Rolled back!`,
      steps,
      safeSequence: null,
      newAvailable: null,
      newProcesses: null,
    };
  }
}

interface DetectionStep {
  processIndex: number;
  pass: boolean;
  message: string;
  work: Vector;
}

function runDetection(
  processes: ProcessRow[],
  available: Vector,
  requests: Vector[]
): { deadlocked: number[]; steps: DetectionStep[] } {
  const work = [...available];
  const finished = processes.map((process) => process.allocation.every((value) => value === 0));
  const steps: DetectionStep[] = [];
  let progress = true;

  while (progress) {
    progress = false;
    for (let i = 0; i < processes.length; i++) {
      if (finished[i]) continue;
      const request = requests[i] || work.map(() => 0);
      const pass = request.every((value, resource) => value <= work[resource]);
      steps.push({
        processIndex: i,
        pass,
        work: [...work],
        message: pass
          ? `${processes[i].id}: Request ${formatVec(request)} ≤ Work ${formatVec(work)}; released ${formatVec(processes[i].allocation)}`
          : `${processes[i].id}: Request ${formatVec(request)} > Work ${formatVec(work)}; waiting`,
      });
      if (pass) {
        work.forEach((value, resource) => {
          work[resource] = value + processes[i].allocation[resource];
        });
        finished[i] = true;
        progress = true;
      }
    }
  }

  return {
    deadlocked: processes.flatMap((_process, index) => finished[index] ? [] : [index]),
    steps,
  };
}

function findWaitEdges(processes: ProcessRow[], available: Vector, requests: Vector[]): Array<[number, number, number]> {
  const edges: Array<[number, number, number]> = [];
  requests.forEach((request, waitingProcess) => {
    request.forEach((amount, resource) => {
      if (amount <= (available[resource] || 0)) return;
      processes.forEach((holder, holdingProcess) => {
        if (holdingProcess !== waitingProcess && holder.allocation[resource] > 0) {
          edges.push([waitingProcess, holdingProcess, resource]);
        }
      });
    });
  });
  return edges;
}

const C_CODE = `#include <stdio.h>

int main(void) {
    int n = 5, m = 3;
    int allocation[5][3] = {{0,1,0},{2,0,0},{3,0,2},{2,1,1},{0,0,2}};
    int max[5][3] = {{7,5,3},{3,2,2},{9,0,2},{2,2,2},{4,3,3}};
    int available[3] = {3,3,2}, need[5][3], work[3], finish[5] = {0};
    int sequence[5], count = 0, progress;
    for (int r = 0; r < m; r++) work[r] = available[r];
    for (int p = 0; p < n; p++)
        for (int r = 0; r < m; r++) need[p][r] = max[p][r] - allocation[p][r];
    do {
        progress = 0;
        for (int p = 0; p < n; p++) if (!finish[p]) {
            int canFinish = 1;
            for (int r = 0; r < m; r++) if (need[p][r] > work[r]) canFinish = 0;
            if (canFinish) {
                for (int r = 0; r < m; r++) work[r] += allocation[p][r];
                finish[p] = 1; sequence[count++] = p; progress = 1;
            }
        }
    } while (progress);
    if (count == n) {
        printf("Safe sequence: ");
        for (int i = 0; i < count; i++) printf("P%d%s", sequence[i], i + 1 == count ? "\\n" : " ");
    } else printf("Unsafe state\\n");
    return 0;
}`;

const translateStep = (text: string, language: Language) => {
  if (language === 'en') return text;
  return text
    .replaceAll('Initialized Work = Available', 'কাজ শুরু = উপলভ্য')
    .replaceAll('Ready to scan processes in order to find a safe execution sequence.', 'নিরাপদ execution sequence খুঁজতে process পরীক্ষা করতে প্রস্তুত।')
    .replaceAll('Following selected safe sequence:', 'নির্বাচিত safe sequence অনুসরণ:')
    .replaceAll('Work increased to', 'কাজ বেড়ে হয়েছে')
    .replaceAll('Check Request ≤ Need', 'Request ≤ Need যাচাই')
    .replaceAll('Check Request ≤ Available', 'Request ≤ Available যাচাই')
    .replaceAll('Pretend Resource Allocation', 'অস্থায়ী Resource বরাদ্দ')
    .replaceAll('Run Safety Algorithm on Tentative State', 'অস্থায়ী অবস্থায় Safety Algorithm চালান')
    .replaceAll('Max claim', 'সর্বোচ্চ দাবি')
    .replaceAll('Tentative', 'অস্থায়ী')
    .replaceAll('completed & released', 'শেষ হয়েছে ও ফেরত দিয়েছে')
    .replaceAll('finished & released', 'শেষ হয়েছে ও ফেরত দিয়েছে')
    .replaceAll('Checking', 'পরীক্ষা')
    .replaceAll('Request', 'অনুরোধ')
    .replaceAll('Need', 'প্রয়োজন')
    .replaceAll('Work', 'কাজ')
    .replaceAll('Available', 'উপলভ্য')
    .replaceAll('Allocation', 'বরাদ্দ')
    .replaceAll(' Alloc =', ' বরাদ্দ =')
    .replaceAll('Resource', 'রিসোর্স')
    .replaceAll('released', 'ফেরত দিয়েছে')
    .replaceAll('waiting', 'অপেক্ষা করছে')
    .replaceAll('can safely acquire all remaining resources and complete.', 'বাকি resource নিরাপদে নিয়ে শেষ করতে পারবে।')
    .replaceAll('Condition satisfied!', 'শর্ত পূরণ হয়েছে!')
    .replaceAll('Insufficient resources', 'পর্যাপ্ত resource নেই')
    .replaceAll('must wait for earlier processes to release resources.', 'আগের process resource ফেরত না দেওয়া পর্যন্ত অপেক্ষা করবে।')
    .replaceAll('System is in a SAFE State!', 'সিস্টেম SAFE অবস্থায় আছে!')
    .replaceAll('UNSAFE State Detected (Deadlock Risk!)', 'UNSAFE অবস্থা (Deadlock-এর ঝুঁকি!)')
    .replaceAll('No remaining process can satisfy', 'আর কোনো process এই শর্ত পূরণ করতে পারছে না')
    .replaceAll('Blocked:', 'আটকে আছে:')
    .replaceAll('All ', 'সব ')
    .replaceAll(' processes completed cleanly. Safe sequence:', 'টি process শেষ হয়েছে। Safe sequence:')
    .replaceAll('Sequence so far:', 'এ পর্যন্ত sequence:');
};

function SafeQuizSequence({ processes, available, sequence }: {
  processes: ProcessRow[];
  available: Vector;
  sequence: string[];
}): boolean {
  if (sequence.length !== processes.length || new Set(sequence).size !== processes.length) return false;
  const work = [...available];
  for (const id of sequence) {
    const process = processes.find((row) => row.id === id);
    if (!process) return false;
    const need = computeNeed(process);
    if (!need.every((value, resource) => value <= work[resource])) return false;
    process.allocation.forEach((value, resource) => { work[resource] += value; });
  }
  return true;
}

function explainQuizFailure(processes: ProcessRow[], available: Vector, sequence: string[]): string {
  const work = [...available];
  const finished = new Set<string>();
  for (let position = 0; position < sequence.length; position++) {
    const id = sequence[position];
    const process = processes.find((row) => row.id === id);
    if (!process || finished.has(id)) return `${id}: invalid or repeated process at position ${position + 1}.`;
    const need = computeNeed(process);
    if (!need.every((value, resource) => value <= work[resource])) {
      return `${id} is blocked at position ${position + 1}: Need ${formatVec(need)} > Available ${formatVec(work)}.`;
    }
    process.allocation.forEach((value, resource) => { work[resource] += value; });
    finished.add(id);
  }
  const missing = processes.find((process) => !finished.has(process.id));
  return missing
    ? `${missing.id} is missing from the sequence; remaining Need ${formatVec(computeNeed(missing))}, Available ${formatVec(work)}.`
    : 'Sequence is not valid.';
}

function createQuizQuestion(): { processes: ProcessRow[]; available: Vector } {
  if (Math.random() >= 0.5) {
    return { processes: cloneProcesses(SLIDE_6_PROCESSES.slice(0, 4)), available: [3, 3, 2] };
  }
  return {
    processes: Array.from({ length: 4 }, (_, index) => ({
      id: `P${index}`,
      allocation: [0, 0, 0],
      max: [2 + Math.floor(Math.random() * 4), 2 + Math.floor(Math.random() * 4), 2 + Math.floor(Math.random() * 4)],
    })),
    available: [0, 0, 0],
  };
}

// --- Main Component ---
export default function App() {
  const [mode, setMode] = useState<ModeKey>('os');
  const [activeTab, setActiveTab] = useState<LabTab>('avoidance');
  const [language, setLanguage] = useState<Language>('en');
  const [processCount, setProcessCount] = useState(5);
  const [resourceCount, setResourceCount] = useState(3);
  const [processes, setProcesses] = useState<ProcessRow[]>(() => cloneProcesses(SLIDE_6_PROCESSES));
  const [available, setAvailable] = useState<Vector>([...SLIDE_6_AVAILABLE]);
  const [activePreset, setActivePreset] = useState<'slide6' | 'unsafe' | 'custom'>('slide6');
  const [editMode, setEditMode] = useState(false);

  // Playback State
  const [forcedOrder, setForcedOrder] = useState<string[] | undefined>(undefined);
  const [stepIdx, setStepIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(1100);
  const [showAllSteps, setShowAllSteps] = useState(false);

  // Request Tester State
  const [reqProcIdx, setReqProcIdx] = useState(1); // Default P1 for textbook demo
  const [reqVec, setReqVec] = useState<Vector>([1, 0, 2]);
  const [reqResult, setReqResult] = useState<RequestTestResult | null>(null);
  const [detectionRequests, setDetectionRequests] = useState<Vector[]>(() =>
    SLIDE_6_PROCESSES.map((_, index) => index === 1 ? [1, 0, 2] : [0, 0, 0])
  );
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [recoveryVictim, setRecoveryVictim] = useState(0);
  const [deadlockExample, setDeadlockExample] = useState(false);
  const [quizQuestion, setQuizQuestion] = useState(createQuizQuestion);
  const { processes: quizProcesses, available: quizAvailable } = quizQuestion;
  const [quizSequence, setQuizSequence] = useState<string[]>([]);
  const [quizFeedback, setQuizFeedback] = useState('');
  const [quizScore, setQuizScore] = useState({ correct: 0, total: 0 });

  // All Safe Sequences Filter
  const [seqStartFilter, setSeqStartFilter] = useState<string>('ALL');

  // Toast Feedback
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  };
  const t = (english: string, bangla: string) => language === 'bn' ? bangla : english;

  const modeCfg = MODE_CONFIGS[mode];
  const entityLabel = t(modeCfg.entityLabel, mode === 'os' ? 'প্রসেস' : mode === 'cloud' ? 'সার্ভিস' : 'ক্লায়েন্ট');
  const modeName = t(modeCfg.name, mode === 'os' ? 'OS মোড' : mode === 'cloud' ? 'Cloud মোড' : 'ব্যাংক মোড');
  const safeReqProcIdx = Math.min(reqProcIdx, processes.length - 1);
  const activeResources = useMemo<ResourceMeta[]>(() => {
    const extras: ResourceMeta[] = mode === 'cloud'
      ? [{ short: 'Disk', label: 'Storage', unit: 'GB' }]
      : mode === 'bank'
      ? [{ short: 'Equity', label: 'Equity Reserve', unit: '$M' }]
      : [{ short: 'D', label: 'Resource D', unit: 'instances' }];
    return [...modeCfg.resources.slice(0, resourceCount), ...extras.slice(0, Math.max(0, resourceCount - modeCfg.resources.length))];
  }, [mode, modeCfg.resources, resourceCount]);

  // Derived Calculations
  const totalResources = useMemo<Vector>(() => {
    const sums: Vector = [...available];
    for (const p of processes) {
      p.allocation.forEach((value, resource) => { sums[resource] += value; });
    }
    return sums;
  }, [processes, available]);

  const steps = useMemo(
    () => buildSafetySteps(processes, available, forcedOrder),
    [processes, available, forcedOrder]
  );

  const safeStepIdx = Math.min(stepIdx, steps.length - 1);
  const currentStep = steps[safeStepIdx];
  const detectionResult = useMemo(
    () => runDetection(processes, available, detectionRequests),
    [processes, available, detectionRequests]
  );
  const waitEdges = useMemo(
    () => findWaitEdges(processes, available, detectionRequests),
    [processes, available, detectionRequests]
  );
  const allSafeData = useMemo(
    () => findAllSafeSequences(processes, available, 200),
    [processes, available]
  );

  const filteredSequences = useMemo(() => {
    if (seqStartFilter === 'ALL') return allSafeData.sequences;
    return allSafeData.sequences.filter((seq) => seq[0] === seqStartFilter);
  }, [allSafeData.sequences, seqStartFilter]);
  const activePlaybackLength = activeTab === 'detection' ? detectionResult.steps.length : steps.length;

  // Playback Timer
  useEffect(() => {
    if (!isPlaying) return;
    if (stepIdx >= activePlaybackLength - 1) {
      const timer = window.setTimeout(() => setIsPlaying(false), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setStepIdx((prev) => Math.min(prev + 1, activePlaybackLength - 1));
    }, speedMs);
    return () => window.clearTimeout(timer);
  }, [isPlaying, stepIdx, activePlaybackLength, speedMs]);

  // Handlers
  const handleLoadSlide6 = (autoPlay = false) => {
    setIsPlaying(false);
    setEditMode(false);
    setProcessCount(SLIDE_6_PROCESSES.length);
    setResourceCount(3);
    setProcesses(cloneProcesses(SLIDE_6_PROCESSES));
    setAvailable([...SLIDE_6_AVAILABLE]);
    setDetectionRequests(SLIDE_6_PROCESSES.map((_, index) => index === 1 ? [1, 0, 2] : [0, 0, 0]));
    setForcedOrder(undefined);
    setStepIdx(0);
    setActivePreset('slide6');
    setReqResult(null);
    setReqProcIdx(1);
    setReqVec([1, 0, 2]);
    setSeqStartFilter('ALL');
    if (autoPlay) {
      window.setTimeout(() => setIsPlaying(true), 120);
      showToast(t('Slide 6 Preset loaded — playing P1 → P3 → P4 → P0 → P2', 'Slide 6 Preset লোড হয়েছে — P1 → P3 → P4 → P0 → P2 চলছে'));
    } else {
      showToast(t('Slide 6 Preset loaded (Available: 3, 3, 2)', 'Slide 6 Preset লোড হয়েছে (Available: 3, 3, 2)'));
    }
  };

  const handleLoadUnsafe = () => {
    setIsPlaying(false);
    setEditMode(false);
    setProcessCount(UNSAFE_DEMO_PROCESSES.length);
    setResourceCount(3);
    setProcesses(cloneProcesses(UNSAFE_DEMO_PROCESSES));
    setAvailable([...UNSAFE_DEMO_AVAILABLE]);
    setDetectionRequests(UNSAFE_DEMO_PROCESSES.map((_, index) => index === 0 ? [1, 1, 0] : [0, 0, 0]));
    setForcedOrder(undefined);
    setStepIdx(0);
    setActivePreset('unsafe');
    setReqResult(null);
    setSeqStartFilter('ALL');
    showToast(t('Unsafe State Preset loaded — run playback to see Deadlock Risk', 'Unsafe State Preset লোড হয়েছে — Deadlock Risk দেখতে চালান'));
  };

  const handlePlayPause = () => {
    if (isPlaying) {
      setIsPlaying(false);
    } else {
      if (stepIdx >= activePlaybackLength - 1) {
        setStepIdx(0);
      }
      setIsPlaying(true);
    }
  };

  const handleNextStep = () => {
    setIsPlaying(false);
    setStepIdx((prev) => Math.min(prev + 1, steps.length - 1));
  };

  const handlePrevStep = () => {
    setIsPlaying(false);
    setStepIdx((prev) => Math.max(prev - 1, 0));
  };

  const handleResetPlayback = () => {
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
  };

  const handleAnimateSequence = (seq: string[]) => {
    setIsPlaying(false);
    setForcedOrder(seq);
    setStepIdx(0);
    window.setTimeout(() => setIsPlaying(true), 120);
    showToast(t(`Animating sequence: ${seq.join(' → ')}`, `Sequence চলছে: ${seq.join(' → ')}`));
  };

  const handleMatrixChange = (
    procIndex: number,
    field: 'allocation' | 'max',
    resIndex: number,
    rawVal: string
  ) => {
    const val = Math.max(0, Math.min(99, parseInt(rawVal || '0', 10) || 0));
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
    setShowAllSteps(false);
    setActivePreset('custom');
    setReqResult(null);
    setProcesses((prev) =>
      prev.map((p, idx) => {
        if (idx !== procIndex) return p;
        const nextAlloc = [...p.allocation];
        const nextMax = [...p.max];
        if (field === 'allocation') {
          nextAlloc[resIndex] = val;
          if (nextMax[resIndex] < val) nextMax[resIndex] = val;
        } else {
          nextMax[resIndex] = val;
          if (nextAlloc[resIndex] > val) nextAlloc[resIndex] = val;
        }
        return { ...p, allocation: nextAlloc, max: nextMax };
      })
    );
  };

  const handleAvailableChange = (resIndex: number, rawVal: string) => {
    const val = Math.max(0, Math.min(99, parseInt(rawVal || '0', 10) || 0));
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
    setShowAllSteps(false);
    setActivePreset('custom');
    setReqResult(null);
    setAvailable((prev) => {
      const next = [...prev];
      next[resIndex] = val;
      return next;
    });
  };

  const handleAddProcess = () => {
    if (processes.length >= 6) return;
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
    setActivePreset('custom');
    setReqResult(null);
    let nextIndex = 0;
    while (processes.some((process) => process.id === `P${nextIndex}`)) nextIndex++;
    const nextId = `P${nextIndex}`;
    setProcesses((prev) => [...prev, {
      id: nextId,
      allocation: Array(resourceCount).fill(0),
      max: Array(resourceCount).fill(2),
    }]);
    setDetectionRequests((prev) => [...prev, Array(resourceCount).fill(0)]);
    setProcessCount((count) => count + 1);
    showToast(t(`Added ${nextId}`, `${nextId} যোগ হয়েছে`));
  };

  const handleRemoveProcess = (idx: number) => {
    if (processes.length <= 2) return;
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
    setActivePreset('custom');
    setReqResult(null);
    setProcesses((prev) => prev.filter((_, i) => i !== idx));
    setDetectionRequests((prev) => prev.filter((_, i) => i !== idx));
    setProcessCount((count) => count - 1);
  };

  const handleRunRequest = (
    overrideProcIdx?: number,
    overrideVec?: Vector
  ) => {
    const pIdx = overrideProcIdx !== undefined ? overrideProcIdx : safeReqProcIdx;
    const source = overrideVec !== undefined ? overrideVec : reqVec;
    const vec = source.slice(0, resourceCount).concat(Array(Math.max(0, resourceCount - source.length)).fill(0));
    if (overrideProcIdx !== undefined) setReqProcIdx(overrideProcIdx);
    if (overrideVec !== undefined) setReqVec([...overrideVec]);
    const result = evaluateResourceRequest(processes, available, pIdx, vec);
    setReqResult(result);
  };

  const handleCommitGrantedRequest = () => {
    if (!reqResult || reqResult.verdict !== 'GRANTED' || !reqResult.newProcesses || !reqResult.newAvailable) {
      return;
    }
    setIsPlaying(false);
    setProcesses(cloneProcesses(reqResult.newProcesses));
    setAvailable([...reqResult.newAvailable]);
    setForcedOrder(undefined);
    setStepIdx(0);
    setActivePreset('custom');
    showToast(t(
      `Applied ${reqResult.processId} request ${formatVec(reqResult.request)} to live matrix!`,
      `${reqResult.processId}-এর request ${formatVec(reqResult.request)} live matrix-এ প্রয়োগ হয়েছে!`
    ));
    setReqResult(null);
    window.setTimeout(() => setIsPlaying(true), 150);
  };

  // Status banner styling
  const bannerStyle = useMemo(() => {
    switch (currentStep.type) {
      case 'check_pass':
      case 'release':
      case 'complete_safe':
        return 'bg-emerald-50 border-emerald-200 text-emerald-900';
      case 'check_fail':
        return 'bg-rose-50 border-rose-200 text-rose-900';
      case 'complete_unsafe':
        return 'bg-red-50 border-red-300 text-red-950';
      default:
        return 'bg-indigo-50 border-indigo-200 text-indigo-950';
    }
  }, [currentStep.type]);

  const progressPct = steps.length > 1 ? Math.round((safeStepIdx / (steps.length - 1)) * 100) : 100;

  const resizeProcessCount = (count: number) => {
    setProcessCount(count);
    setProcesses((previous) => {
      if (count <= previous.length) return previous.slice(0, count);
      const usedIds = new Set(previous.map((process) => process.id));
      const additions = Array.from({ length: count - previous.length }, () => {
        let index = 0;
        while (usedIds.has(`P${index}`)) index++;
        usedIds.add(`P${index}`);
        const vector = Array.from({ length: resourceCount }, () => 0);
        return { id: `P${index}`, allocation: [...vector], max: vector.map(() => 2) };
      });
      return [...previous, ...additions];
    });
    setDetectionRequests((previous) => count <= previous.length
      ? previous.slice(0, count)
      : [...previous, ...Array.from({ length: count - previous.length }, () => Array(resourceCount).fill(0))]);
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
    setReqResult(null);
  };

  const resizeResourceCount = (count: number) => {
    const resize = (vector: Vector) => vector.slice(0, count).concat(Array(Math.max(0, count - vector.length)).fill(0));
    setResourceCount(count);
    setProcesses((previous) => previous.map((process) => ({
      ...process,
      allocation: resize(process.allocation),
      max: resize(process.max),
    })));
    setAvailable((previous) => resize(previous));
    setReqVec((previous) => resize(previous));
    setDetectionRequests((previous) => previous.map(resize));
    setIsPlaying(false);
    setForcedOrder(undefined);
    setStepIdx(0);
    setReqResult(null);
  };

  const loadDetectionExample = () => {
    const deadlock = !deadlockExample;
    setDeadlockExample(deadlock);
    setProcessCount(2);
    setResourceCount(2);
    setProcesses([
      { id: 'P0', allocation: [1, 0], max: [2, 1] },
      { id: 'P1', allocation: [0, 1], max: [1, 2] },
    ]);
    setAvailable([0, 0]);
    setDetectionRequests(deadlock ? [[0, 1], [1, 0]] : [[0, 0], [0, 0]]);
    setStepIdx(0);
    setShowAllSteps(false);
    setIsPlaying(false);
    setRecoveryMessage('');
    showToast(deadlock ? t('Deadlock example loaded', 'ডেডলক উদাহরণ লোড হয়েছে') : t('No-deadlock example loaded', 'ডেডলকবিহীন উদাহরণ লোড হয়েছে'));
  };

  const generateQuiz = () => {
    setQuizQuestion(createQuizQuestion());
    setQuizSequence([]);
    setQuizFeedback('');
  };

  const checkQuizSequence = (claimUnsafe = false) => {
    const result = runQuickSafetyCheck(quizProcesses, quizAvailable);
    const valid = claimUnsafe ? !result.isSafe : result.isSafe &&
      SafeQuizSequence({ processes: quizProcesses, available: quizAvailable, sequence: quizSequence });
    setQuizScore((score) => ({ total: score.total + 1, correct: score.correct + (valid ? 1 : 0) }));
    setQuizFeedback(valid
      ? (language === 'bn' ? 'সঠিক উত্তর!' : 'Correct!')
      : result.isSafe
      ? `${language === 'bn' ? 'ভুল sequence।' : 'Incorrect sequence.'} ${translateStep(explainQuizFailure(quizProcesses, quizAvailable, quizSequence), language)} ${language === 'bn' ? 'একটি সঠিক sequence:' : 'One valid sequence:'} ${result.sequence.join(' → ')}`
      : claimUnsafe
      ? `${language === 'bn' ? 'ভুল—safe sequence আছে:' : 'Incorrect—safe sequence exists:'} ${result.sequence.join(' → ')}`
      : `${language === 'bn' ? 'কোনো safe sequence নেই। আটকে আছে:' : 'No safe sequence. Blocked:'} ${result.blocked.join(', ')}. ${translateStep(explainQuizFailure(quizProcesses, quizAvailable, quizSequence), language)}`);
  };

  const recoverProcess = (processIndex: number, strategy: 'terminate' | 'preempt') => {
    const selected = processes[processIndex];
    const released = [...selected.allocation];
    const restoredRequest = (detectionRequests[processIndex] || released.map(() => 0))
      .map((value, resource) => value + released[resource]);
    setAvailable((previous) => previous.map((value, resource) => value + released[resource]));
    if (strategy === 'terminate') {
      setProcesses((previous) => previous.filter((_, index) => index !== processIndex));
      setDetectionRequests((previous) => previous.filter((_, index) => index !== processIndex));
      setProcessCount((count) => count - 1);
      setRecoveryMessage(`${language === 'bn' ? 'বন্ধ করা হয়েছে' : 'Terminated'} ${selected.id}. Released ${formatVec(released)}`);
    } else {
      setProcesses((previous) => previous.map((process, index) => index === processIndex
        ? { ...process, allocation: process.allocation.map(() => 0) }
        : process));
      setDetectionRequests((previous) => previous.map((request, index) => index === processIndex
        ? restoredRequest
        : request));
      setRecoveryMessage(`${language === 'bn' ? 'Resource preempt করে process rollback হয়েছে' : 'Preempted resources; process rolled back'} ${selected.id}. ${language === 'bn' ? 'পুনরুদ্ধারকৃত Request:' : 'Restored Request:'} ${formatVec(restoredRequest)}.`);
    }
    setStepIdx(0);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans selection:bg-indigo-100 selection:text-indigo-900">
      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-lg">
          <Zap className="h-4 w-4 text-amber-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Top Navigation & Mode Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg leading-tight">
                {t("Banker's Algorithm Visualizer", 'Banker’s Algorithm ভিজ্যুয়ালাইজার')}
              </h1>
              <p className="text-xs text-slate-500">
                {t('Deadlock Avoidance & Live Request Simulator', 'ডেডলক এভয়ডেন্স ও লাইভ রিকোয়েস্ট সিমুলেটর')}
              </p>
            </div>
          </div>

          {/* Mode Toggle (OS / Cloud / Bank) */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200"
              role="group"
              aria-label={t('Resource Mode Toggle', 'রিসোর্স মোড নির্বাচন')}
            >
              {(
                [
                  { key: 'os', label: 'OS Mode', icon: Terminal },
                  { key: 'cloud', label: 'Cloud Mode', icon: Cpu },
                  { key: 'bank', label: 'Bank Mode', icon: Landmark },
                ] as const
              ).map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMode(key)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all ${
                    mode === key
                      ? 'bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t(label, key === 'os' ? 'OS মোড' : key === 'cloud' ? 'Cloud মোড' : 'ব্যাংক মোড')}</span>
                </button>
              ))}
            </div>

            {/* Slide 6 Preset One-Click Button */}
            <button
              type="button"
              onClick={() => handleLoadSlide6(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold shadow-sm transition-all ${
                activePreset === 'slide6'
                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>{t('Run Slide 6 Preset', 'Slide 6 চালান')}</span>
            </button>
            <button
              type="button"
              onClick={() => setLanguage((current) => current === 'en' ? 'bn' : 'en')}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-50"
            >
              {language === 'en' ? 'বাংলা' : 'English'}
            </button>
          </div>
        </div>
      </header>

      <nav className="mx-auto flex max-w-7xl gap-1 border-b border-slate-200 bg-white px-4 sm:px-6" aria-label="Algorithm tabs">
        {([
          ['avoidance', t('Avoidance', 'এভয়ডেন্স')],
          ['detection', t('Detection', 'ডিটেকশন')],
          ['quiz', t('Quiz', 'কুইজ')],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => { setActiveTab(key); setStepIdx(0); setIsPlaying(false); setShowAllSteps(false); }}
            className={`border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
              activeTab === key ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 space-y-5">
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            {t('Processes', 'প্রসেস')}
            <select value={processCount} onChange={(event) => resizeProcessCount(Number(event.target.value))} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              {[...(processCount < 2 ? [processCount] : []), 2, 3, 4, 5, 6].filter((count, index, list) => list.indexOf(count) === index).map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            {t('Resources', 'রিসোর্স')}
            <select value={resourceCount} onChange={(event) => resizeResourceCount(Number(event.target.value))} className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              {[2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => activeTab === 'detection' ? loadDetectionExample() : activePreset === 'unsafe' ? handleLoadSlide6(false) : handleLoadUnsafe()} className="ml-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100">
            {t('Load example', 'উদাহরণ লোড')}
          </button>
        </div>
        {activeTab === 'avoidance' && (
        <div className="space-y-5">
        {/* Top Row: Live Available / Work Cards + Safe Sequence Trail */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Available / Work Resource Pool */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {safeStepIdx === 0 ? t('Initial Available Pool', 'প্রাথমিক Available Pool') : t('Current Work (Available) Pool', 'বর্তমান Work (Available) Pool')}
                </span>
                {safeStepIdx > 0 && (
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200">
                    {t('Live Simulation', 'লাইভ সিমুলেশন')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleLoadSlide6(false)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  {t('Slide 6 (3,3,2)', 'Slide 6 (3,3,2)')}
                </button>
                <button
                  type="button"
                  onClick={handleLoadUnsafe}
                  className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 transition-colors"
                >
                  {t('Unsafe Demo', 'অনিরাপদ উদাহরণ')}
                </button>
              </div>
            </div>

            <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${resourceCount}, minmax(0, 1fr))` }}>
              {activeResources.map((res, rIdx) => {
                const currentVal = currentStep.work[rIdx];
                const totalVal = Math.max(1, totalResources[rIdx]);
                const pct = Math.min(100, Math.round((currentVal / totalVal) * 100));
                const deltaVal = currentStep.delta ? currentStep.delta[rIdx] : 0;
                const isFailing =
                  currentStep.type === 'check_fail' &&
                  currentStep.failingResources.includes(rIdx);

                return (
                  <div
                    key={res.short}
                    className={`relative rounded-xl border p-3 transition-all duration-300 ${
                      deltaVal > 0
                        ? 'border-emerald-300 bg-emerald-50/70 ring-2 ring-emerald-200/70'
                        : isFailing
                        ? 'border-rose-300 bg-rose-50/70 ring-2 ring-rose-200/70'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-slate-700 truncate">
                        {res.short}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        / {totalResources[rIdx]} {res.unit}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-baseline gap-2">
                      {editMode ? (
                        <input
                          type="number"
                          min={0}
                          max={99}
                          value={available[rIdx]}
                          onChange={(e) => handleAvailableChange(rIdx, e.target.value)}
                          aria-label={`Available ${res.label}`}
                          className="w-16 rounded-lg border border-indigo-300 bg-white px-2 py-1 font-mono text-lg font-bold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                      ) : (
                        <span className="font-mono text-2xl font-extrabold text-slate-900">
                          {currentVal}
                        </span>
                      )}

                      {deltaVal > 0 && !editMode && (
                        <span className="inline-flex items-center rounded-full bg-emerald-600 px-1.5 py-0.5 font-mono text-[11px] font-bold text-white animate-bounce">
                          +{deltaVal}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          deltaVal > 0
                            ? 'bg-emerald-500'
                            : isFailing
                            ? 'bg-rose-500'
                            : 'bg-indigo-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Safe Sequence Trail & Verdict */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {t('Safe Sequence Progress', 'Safe Sequence অগ্রগতি')}
                </span>
                {allSafeData.sequences.length > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('Safe State', 'নিরাপদ অবস্থা')}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 border border-rose-200">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    {t('Unsafe State', 'অনিরাপদ অবস্থা')}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-h-[48px] rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-2.5">
                {currentStep.sequence.length === 0 ? (
                  <span className="text-xs text-slate-400">
                    {t('Press Play or Next Step to build the safe sequence...', 'Safe sequence দেখতে Play বা Next Step চাপুন...')}
                  </span>
                ) : (
                  currentStep.sequence.map((pid, idx) => (
                    <React.Fragment key={`${pid}-${idx}`}>
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-bold shadow-sm transition-all ${
                          idx === currentStep.sequence.length - 1 &&
                          currentStep.type === 'release'
                            ? 'bg-emerald-600 text-white scale-105'
                            : 'bg-white text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ backgroundColor: processColor(pid) }} />
                        {pid}
                      </span>
                      {idx < currentStep.sequence.length - 1 && (
                        <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </React.Fragment>
                  ))
                )}
              </div>
            </div>

            {/* Playback Controls Bar */}
            <div className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleResetPlayback}
                  title="Reset Playback"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handlePrevStep}
                  disabled={safeStepIdx === 0}
                  title="Previous Step"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                >
                  <SkipBack className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={handlePlayPause}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-semibold text-white hover:bg-indigo-700 shadow-sm transition-colors"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5 fill-current" />
                      <span>{t('Pause', 'বিরতি')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{safeStepIdx >= steps.length - 1 ? t('Replay', 'আবার চালান') : t('Play', 'চালান')}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNextStep}
                  disabled={safeStepIdx >= steps.length - 1}
                  title="Next Step"
                  className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors"
                >
                  <span>{t('Next', 'পরবর্তী')}</span>
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllSteps((visible) => !visible)}
                  className={`inline-flex h-9 items-center rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                    showAllSteps ? 'border-indigo-300 bg-indigo-50 text-indigo-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {showAllSteps ? t('Hide Steps', 'ধাপ লুকান') : t('Show All', 'সব ধাপ')}
                </button>
              </div>

              {/* Speed Selector */}
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-medium text-slate-400 mr-1">{t('Speed:', 'গতি:')}</span>
                {[
                  { label: '0.75x', ms: 1600 },
                  { label: '1x', ms: 1100 },
                  { label: '2x', ms: 550 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setSpeedMs(opt.ms)}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                      speedMs === opt.ms
                        ? 'bg-indigo-100 text-indigo-700'
                        : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
        {showAllSteps && (
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">{t('Complete safety trace', 'সম্পূর্ণ safety trace')}</h2>
            <ol className="space-y-2">
              {steps.map((step, index) => (
                <li key={`${step.type}-${index}`} className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2 text-xs">
                  <span className="font-mono font-bold text-indigo-700">{index + 1}.</span>
                  <div><b>{translateStep(step.message, language)}</b><div className="mt-0.5 text-slate-500">{translateStep(step.detail, language)}</div></div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Active Step Narrative Banner */}
        <section
          className={`rounded-2xl border px-4 py-3 transition-colors duration-300 ${bannerStyle}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              {currentStep.type === 'check_fail' || currentStep.type === 'complete_unsafe' ? (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
              ) : currentStep.type === 'check_pass' ||
                currentStep.type === 'release' ||
                currentStep.type === 'complete_safe' ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              ) : (
                <Zap className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
              )}
              <div>
                <p className="text-sm font-bold leading-snug">{translateStep(currentStep.message, language)}</p>
                <p className="text-xs opacity-85 mt-0.5">{translateStep(currentStep.detail, language)}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-xs font-semibold opacity-75">
                {t('Step', 'ধাপ')} {safeStepIdx + 1} / {steps.length}
              </span>
              <div className="h-2 w-20 overflow-hidden rounded-full bg-black/10">
                <div
                  className="h-full rounded-full bg-current transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Main Workspace Grid: Matrix Table (Left) + Live Request Tester & All Sequences (Right) */}
        <section className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
          {/* Left 7 cols: Process Matrix Table + All Safe Sequences */}
          <div className="lg:col-span-7 space-y-5">
            {/* Resource Allocation Matrix Card */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {t('Resource Allocation Matrix', 'রিসোর্স বরাদ্দ ম্যাট্রিক্স')} ({modeName})
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t('Formula:', 'সূত্র:')} <span className="font-mono font-semibold text-slate-700">Need = Max − Allocation</span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {editMode && processes.length < 6 && (
                    <button
                      type="button"
                      onClick={handleAddProcess}
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t(`Add ${modeCfg.entityLabel}`, `${entityLabel} যোগ করুন`)}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setEditMode((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      editMode
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {editMode ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>{t('Done Editing', 'সম্পাদনা শেষ')}</span>
                      </>
                    ) : (
                      <>
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>{t('Edit Matrix', 'ম্যাট্রিক্স সম্পাদনা')}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 pl-4 pr-2">{entityLabel}</th>
                      <th className="py-2.5 px-2 text-center">
                        <div>{t('Allocation', 'বরাদ্দ')}</div>
                        <div className="mt-0.5 font-mono text-[10px] font-semibold text-slate-400">
                          {activeResources.map((r) => r.short).join(' · ')}
                        </div>
                      </th>
                      <th className="py-2.5 px-2 text-center">
                        <div>{t('Max', 'সর্বোচ্চ')}</div>
                        <div className="mt-0.5 font-mono text-[10px] font-semibold text-slate-400">
                          {activeResources.map((r) => r.short).join(' · ')}
                        </div>
                      </th>
                      <th className="py-2.5 px-2 text-center">
                        <div>{t('Need', 'প্রয়োজন')}</div>
                        <div className="mt-0.5 font-mono text-[10px] font-semibold text-indigo-500">
                          {activeResources.map((r) => r.short).join(' · ')}
                        </div>
                      </th>
                      <th className="py-2.5 pl-2 pr-4 text-right">{t('Status', 'অবস্থা')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {processes.map((proc, idx) => {
                      const need = computeNeed(proc);
                      const isFinished = currentStep.finished[idx];
                      const isActive = currentStep.processIndex === idx;
                      const isPass =
                        isActive &&
                        (currentStep.type === 'check_pass' || currentStep.type === 'release');
                      const isFail = isActive && currentStep.type === 'check_fail';
                      const finishOrder = currentStep.sequence.indexOf(proc.id);

                      let rowClass = 'hover:bg-slate-50/80 transition-colors';
                      if (isPass) {
                        rowClass = 'bg-emerald-50/90 ring-1 ring-inset ring-emerald-300';
                      } else if (isFail) {
                        rowClass = 'bg-rose-50/90 ring-1 ring-inset ring-rose-300';
                      } else if (isFinished) {
                        rowClass = 'bg-emerald-50/30 text-slate-500';
                      }

                      return (
                        <tr key={proc.id} className={rowClass}>
                          <td className="py-3 pl-4 pr-2">
                            <div className="flex items-center gap-2">
                              <span
                                style={{ backgroundColor: processColor(proc.id), color: proc.id === 'P3' ? '#111827' : '#fff' }}
                                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                                  isPass
                                    ? 'bg-emerald-600 text-white'
                                    : isFail
                                    ? 'bg-rose-600 text-white'
                                    : isFinished
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-slate-100 text-slate-800'
                                }`}
                              >
                                {proc.id}
                              </span>
                              <div className="hidden sm:block">
                                <div className="text-xs font-semibold text-slate-700">
                                  {modeCfg.processAliases[proc.id] || `Task ${idx}`}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Allocation */}
                          <td className="py-3 px-2">
                            <div className="flex items-center justify-center gap-1.5">
                              {proc.allocation.map((val, rIdx) =>
                                editMode ? (
                                  <input
                                    key={rIdx}
                                    type="number"
                                    min={0}
                                    max={99}
                                    value={val}
                                    onChange={(e) =>
                                      handleMatrixChange(idx, 'allocation', rIdx, e.target.value)
                                    }
                                    aria-label={`${proc.id} Allocation ${activeResources[rIdx].short}`}
                                    className="w-10 rounded-md border border-slate-300 bg-white px-1 py-1 text-center font-mono text-xs font-semibold focus:border-indigo-500 focus:outline-none"
                                  />
                                ) : (
                                  <span
                                    key={rIdx}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md font-mono text-xs font-semibold ${
                                      isActive && currentStep.type === 'release' && val > 0
                                        ? 'bg-emerald-600 text-white font-bold shadow-sm'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {val}
                                  </span>
                                )
                              )}
                            </div>
                          </td>

                          {/* Max */}
                          <td className="py-3 px-2">
                            <div className="flex items-center justify-center gap-1.5">
                              {proc.max.map((val, rIdx) =>
                                editMode ? (
                                  <input
                                    key={rIdx}
                                    type="number"
                                    min={0}
                                    max={99}
                                    value={val}
                                    onChange={(e) =>
                                      handleMatrixChange(idx, 'max', rIdx, e.target.value)
                                    }
                                    aria-label={`${proc.id} Max ${activeResources[rIdx].short}`}
                                    className="w-10 rounded-md border border-slate-300 bg-white px-1 py-1 text-center font-mono text-xs font-semibold focus:border-indigo-500 focus:outline-none"
                                  />
                                ) : (
                                  <span
                                    key={rIdx}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-100/70 font-mono text-xs font-medium text-slate-600"
                                  >
                                    {val}
                                  </span>
                                )
                              )}
                            </div>
                          </td>

                          {/* Need */}
                          <td className="py-3 px-2">
                            <div className="flex items-center justify-center gap-1.5">
                              {need.map((val, rIdx) => {
                                const resFailed =
                                  isFail && currentStep.failingResources.includes(rIdx);
                                return (
                                  <span
                                    key={rIdx}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md font-mono text-xs font-bold transition-colors ${
                                      resFailed
                                        ? 'bg-rose-600 text-white ring-2 ring-rose-300'
                                        : isPass
                                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                        : isFinished
                                        ? 'bg-slate-100 text-slate-400'
                                        : 'bg-indigo-50 text-indigo-800 border border-indigo-100'
                                    }`}
                                  >
                                    {val}
                                  </span>
                                );
                              })}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="py-3 pl-2 pr-4 text-right">
                            {editMode && processes.length > 2 ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveProcess(idx)}
                                title={`Remove ${proc.id}`}
                                className="inline-flex items-center rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            ) : isActive && currentStep.type === 'release' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white">
                                <CheckCircle2 className="h-3 w-3" />
                                {t('Released', 'রিসোর্স ফেরত')}
                              </span>
                            ) : isPass ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                                {t('Need ≤ Work', 'Need ≤ Work')}
                              </span>
                            ) : isFail ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-bold text-rose-800">
                                {t('Must Wait', 'অপেক্ষা করতে হবে')}
                              </span>
                            ) : isFinished ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                                {t(`Done #${finishOrder + 1}`, `শেষ #${finishOrder + 1}`)}
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-500">
                                {t('Waiting', 'অপেক্ষমাণ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* All Safe Sequences Viewer */}
            <div className="print-hide rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <ListTree className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    {t('All Valid Safe Sequences', 'সব বৈধ Safe Sequence')}
                  </h2>
                  <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-xs font-bold text-indigo-700 border border-indigo-200">
                    {allSafeData.sequences.length}
                    {allSafeData.capped ? '+' : ''} {t('found', 'টি পাওয়া গেছে')}
                  </span>
                </div>

                {/* Filter by starting process */}
                {allSafeData.sequences.length > 0 && (
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[11px] text-slate-400 mr-1">{t('Starts with:', 'শুরু:')}</span>
                    {['ALL', ...Array.from(new Set(allSafeData.sequences.map((s) => s[0])))].map(
                      (pid) => (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => setSeqStartFilter(pid)}
                          className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ${
                            seqStartFilter === pid
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {pid}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {allSafeData.sequences.length === 0 ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>
                    {t('Zero valid safe sequences exist for the current state. The system is in an unsafe state with deadlock risk.', 'এই অবস্থায় কোনো safe sequence নেই। সিস্টেম unsafe এবং deadlock ঝুঁকিতে আছে।')}
                  </span>
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-500 mb-2.5">
                    {t('Click any sequence below to animate it step-by-step on the matrix above:', 'নিচের sequence-এ ক্লিক করে matrix-এ ধাপে ধাপে দেখুন:')}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                    {filteredSequences.map((seq, idx) => {
                      const isCurrent =
                        forcedOrder && forcedOrder.join(',') === seq.join(',');
                      return (
                        <button
                          key={seq.join('-')}
                          type="button"
                          onClick={() => handleAnimateSequence(seq)}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-all ${
                            isCurrent
                              ? 'border-indigo-400 bg-indigo-50 text-indigo-900 ring-1 ring-indigo-300'
                              : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-indigo-300 hover:bg-white'
                          }`}
                        >
                          <span className="font-mono text-xs font-semibold">
                            {seq.join(' → ')}
                          </span>
                          <span className="text-[10px] font-semibold text-indigo-600 ml-2 shrink-0">
                            #{idx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Right 5 cols: Live Request Tester (Q&A Weapon) */}
          <div className="print-hide lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5">
                  <Send className="h-4 w-4 text-indigo-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    {t('Live Request Tester (Q&A Simulator)', 'লাইভ Request Tester (Q&A Simulator)')}
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t(
                    'Runs the 5-step Resource-Request Algorithm to decide GRANTED vs DENIED.',
                    'GRANTED নাকি DENIED হবে তা নির্ধারণে ৫ ধাপের Resource-Request Algorithm চালায়।'
                  )}
                </p>
              </div>
            </div>

            {/* One-Click Q&A Test Cases */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t('Quick Live-Demo Scenarios (Slide 6)', 'দ্রুত Live-Demo উদাহরণ (Slide 6)')}
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleRunRequest(Math.min(1, processes.length - 1), [1, 0, 2])}
                  className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-left text-xs font-semibold text-emerald-800 hover:bg-emerald-100 transition-colors"
                >
                  <div>{t('Safe Request', 'নিরাপদ Request')}</div>
                  <div className="font-mono text-[11px] font-normal text-emerald-700">
                    P1 → (1, 0, 2)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleRunRequest(Math.min(4, processes.length - 1), [3, 3, 1])}
                  className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-left text-xs font-semibold text-rose-800 hover:bg-rose-100 transition-colors"
                >
                  <div>{t('Unsafe (Deadlock!)', 'অনিরাপদ (Deadlock!)')}</div>
                  <div className="font-mono text-[11px] font-normal text-rose-700">
                    P4 → (3, 3, 1)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleRunRequest(Math.min(1, processes.length - 1), [2, 0, 0])}
                  className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-left text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
                >
                  <div>{t('Exceeds Need', 'Need-এর বেশি')}</div>
                  <div className="font-mono text-[11px] font-normal text-amber-800">
                    P1 → (2, 0, 0)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleRunRequest(0, [4, 0, 0])}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  <div>{t('Exceeds Available', 'Available-এর বেশি')}</div>
                  <div className="font-mono text-[11px] font-normal text-slate-500">
                    P0 → (4, 0, 0)
                  </div>
                </button>
              </div>
            </div>

            {/* Custom Request Form */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunRequest();
              }}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3"
            >
              <div>
                <label
                  htmlFor="req-process"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {t(`Requesting ${modeCfg.entityLabel}`, `${entityLabel} অনুরোধ করছে`)}
                </label>
                <select
                  id="req-process"
                  value={safeReqProcIdx}
                  onChange={(e) => setReqProcIdx(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                >
                  {processes.map((p, idx) => {
                    const nd = computeNeed(p);
                    return (
                      <option key={p.id} value={idx}>
                        {p.id} ({modeCfg.processAliases[p.id] || `Task ${idx}`}) — {t('Current Need:', 'বর্তমান Need:')}{' '}
                        {formatVec(nd)}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('Requested Resources', 'চাওয়া Resources')}
                </span>
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${resourceCount}, minmax(0, 1fr))` }}>
                  {activeResources.map((res, rIdx) => (
                    <div key={res.short}>
                      <label
                        htmlFor={`req-r-${rIdx}`}
                        className="block text-[11px] font-medium text-slate-500 mb-0.5"
                      >
                        {res.short}
                      </label>
                      <input
                        id={`req-r-${rIdx}`}
                        type="number"
                        min={0}
                        max={99}
                        value={reqVec[rIdx]}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(99, parseInt(e.target.value || '0', 10) || 0));
                          setReqVec((prev) => {
                            const next = [...prev];
                            next[rIdx] = val;
                            return next;
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-center font-mono text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 shadow-sm transition-colors"
              >
                <Zap className="h-3.5 w-3.5 text-amber-400" />
                <span>{t('Test Request (Run 5-Step Procedure)', 'Request পরীক্ষা (৫ ধাপ)')}</span>
              </button>
            </form>

            {/* 5-Step Verification Result Panel */}
            {reqResult ? (
              <div className="space-y-3">
                {/* Big Verdict Banner */}
                <div
                  className={`rounded-xl border p-3.5 ${
                    reqResult.verdict === 'GRANTED'
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                      : 'border-rose-300 bg-rose-50 text-rose-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {reqResult.verdict === 'GRANTED' ? (
                        <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
                      ) : (
                        <ShieldAlert className="h-5 w-5 text-rose-600 shrink-0" />
                      )}
                      <span className="text-sm font-extrabold tracking-tight">
                        {t(reqResult.verdictTitle, reqResult.verdict === 'GRANTED' ? 'অনুমোদিত (নিরাপদ অবস্থা)' : reqResult.verdict === 'DENIED_NEED' ? 'প্রত্যাখ্যাত (Max claim-এর বেশি)' : reqResult.verdict === 'DENIED_AVAIL' ? 'অপেক্ষা করতে হবে (রিসোর্স নেই)' : 'প্রত্যাখ্যাত (অনিরাপদ অবস্থা)')}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-bold opacity-80">
                      {reqResult.processId} → {formatVec(reqResult.request)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed opacity-90">
                    {translateStep(reqResult.verdictReason, language)}
                  </p>

                  {reqResult.verdict === 'GRANTED' && (
                    <button
                      type="button"
                      onClick={handleCommitGrantedRequest}
                      className="mt-3 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm transition-colors"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>{t('Apply Allocation to Live Matrix & Animate', 'Allocation প্রয়োগ করে Live Matrix চালান')}</span>
                    </button>
                  )}
                </div>

                {/* Step-by-step 5-point breakdown */}
                <ol className="space-y-2">
                  {reqResult.steps.map((st) => (
                    <li
                      key={st.stepNumber}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs ${
                        st.status === 'pass'
                          ? 'border-emerald-200 bg-emerald-50/40'
                          : st.status === 'fail'
                          ? 'border-rose-200 bg-rose-50/50'
                          : st.status === 'info'
                          ? 'border-indigo-200 bg-indigo-50/40'
                          : 'border-slate-200 bg-slate-50/60 opacity-60'
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-bold ${
                          st.status === 'pass'
                            ? 'bg-emerald-600 text-white'
                            : st.status === 'fail'
                            ? 'bg-rose-600 text-white'
                            : st.status === 'info'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-300 text-slate-600'
                        }`}
                      >
                        {st.stepNumber}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-slate-800">{translateStep(st.title, language)}</div>
                        <div className="text-slate-600 mt-0.5 leading-snug">{translateStep(st.detail, language)}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center text-xs text-slate-500">
                {t('Choose a quick scenario above or enter any custom request vector to watch the 5-step Resource-Request Algorithm run live.', 'দ্রুত উদাহরণ বেছে নিন বা custom request দিয়ে ৫ ধাপের Resource-Request Algorithm দেখুন।')}
              </div>
            )}
          </div>
        </section>
        </div>
        )}

        {activeTab === 'detection' && (
          <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{t('Deadlock Detection', 'ডেডলক ডিটেকশন')}</h2>
                    <p className="text-xs text-slate-500">{t('Allocation + Request + Available; Max claim is not used.', 'বরাদ্দ + অনুরোধ + উপলভ্য; সর্বোচ্চ দাবি ব্যবহার হয় না।')}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => { setStepIdx(0); setShowAllSteps(false); setIsPlaying(false); }} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700">{t('Detect Deadlock', 'ডেডলক শনাক্ত করুন')}</button>
                    <button type="button" onClick={handlePlayPause} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">
                      {isPlaying ? <Pause className="h-3.5 w-3.5"/> : <Play className="h-3.5 w-3.5"/>}{isPlaying ? t('Pause', 'বিরতি') : t('Play', 'চালান')}
                    </button>
                    <button type="button" disabled={stepIdx === 0} onClick={() => { setIsPlaying(false); setStepIdx((index) => Math.max(0, index - 1)); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">{t('Previous', 'পূর্ববর্তী')}</button>
                    <button type="button" disabled={stepIdx >= detectionResult.steps.length - 1} onClick={() => { setIsPlaying(false); setStepIdx((index) => Math.min(detectionResult.steps.length - 1, index + 1)); }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40">{t('Next', 'পরবর্তী')}</button>
                    <button type="button" onClick={() => setShowAllSteps(true)} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700">{t('Show All', 'সব দেখুন')}</button>
                    <div className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">{t('Speed:', 'গতি:')}
                      {[{ label: '0.75x', ms: 1600 }, { label: '1x', ms: 1100 }, { label: '2x', ms: 550 }].map((speed) => (
                        <button key={speed.label} type="button" onClick={() => setSpeedMs(speed.ms)} className={`rounded px-1.5 py-1 ${speedMs === speed.ms ? 'bg-indigo-100 text-indigo-700' : 'hover:bg-slate-100'}`}>{speed.label}</button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead><tr className="border-b bg-slate-50 text-[10px] uppercase text-slate-500">
                      <th className="px-2 py-2">{entityLabel}</th>
                      <th className="px-2 py-2 text-center">{t('Allocation', 'বরাদ্দ')}</th>
                      <th className="px-2 py-2 text-center">{t('Request', 'অনুরোধ')}</th>
                    </tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {processes.map((process, index) => (
                        <tr key={process.id} className={detectionResult.deadlocked.includes(index) ? 'bg-rose-50' : ''}>
                          <th className="px-2 py-2">
                            <span className="mr-2 inline-block h-3 w-3 rounded-full" style={{ backgroundColor: processColor(process.id) }} />
                            {process.id} <span className="text-slate-400">{modeCfg.processAliases[process.id] || ''}</span>
                          </th>
                          <td className="px-2 py-2"><div className="flex justify-center gap-1">{process.allocation.map((value, resource) => <span className="rounded bg-slate-100 px-2 py-1 font-mono" key={resource}>{value}</span>)}</div></td>
                          <td className="px-2 py-2"><div className="flex justify-center gap-1">{activeResources.map((resource, r) => (
                            <input
                              key={resource.short}
                              type="number"
                              min={0}
                              max={99}
                              aria-label={`${process.id} Request ${resource.short}`}
                              value={detectionRequests[index]?.[r] ?? 0}
                              onChange={(event) => {
                                const value = Math.max(0, Math.min(99, Number.parseInt(event.target.value || '0', 10) || 0));
                                setDetectionRequests((previous) => previous.map((requestRow, row) => row !== index ? requestRow : requestRow.map((item, column) => column === r ? value : item)));
                                setStepIdx(0);
                                setShowAllSteps(false);
                                setIsPlaying(false);
                                setRecoveryMessage('');
                              }}
                              className="w-12 rounded-md border border-slate-300 px-1 py-1 text-center font-mono"
                            />
                          ))}</div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {activeResources.map((resource, index) => (
                    <label className="flex items-center gap-2 rounded-lg bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-600" key={resource.short}>
                      {resource.short} {t('Available', 'উপলভ্য')}
                      <input type="number" min={0} max={99} value={available[index] ?? 0} onChange={(event) => handleAvailableChange(index, event.target.value)} className="w-14 rounded border border-slate-300 px-1 py-1 text-center" />
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className={`rounded-xl border p-3 text-sm font-bold ${detectionResult.deadlocked.length ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
                  {detectionResult.deadlocked.length
                    ? `${t('Deadlock detected:', 'ডেডলক শনাক্ত হয়েছে:')} ${detectionResult.deadlocked.map((index) => processes[index]?.id).filter(Boolean).join(', ')}`
                    : t('No deadlock detected.', 'কোনো ডেডলক শনাক্ত হয়নি।')}
                </div>
                <div className="mt-3 space-y-2">
                  {(showAllSteps ? detectionResult.steps : detectionResult.steps.slice(0, stepIdx + 1)).map((step, index) => (
                    <div className={`flex items-center gap-2 rounded-lg border p-2 text-xs ${step.pass ? 'border-emerald-100 bg-emerald-50/50' : 'border-rose-100 bg-rose-50/50'}`} key={`${step.processIndex}-${index}`}>
                      <span className="grid h-6 w-6 place-items-center rounded-full text-[10px] font-bold text-white" style={{ backgroundColor: processColor(processes[step.processIndex]?.id || 'P0'), color: processes[step.processIndex]?.id === 'P3' ? '#111827' : '#fff' }}>{index + 1}</span>
                      <span>{language === 'bn' ? translateStep(step.message, language) : step.message}</span>
                    </div>
                  ))}
                </div>
                {(detectionResult.deadlocked.length > 0 || recoveryMessage) && (
                  <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <h3 className="mb-2 text-xs font-bold text-amber-900">{t('Recovery', 'রিকভারি')}</h3>
                    {detectionResult.deadlocked.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <select value={detectionResult.deadlocked.includes(recoveryVictim) ? recoveryVictim : detectionResult.deadlocked[0]} onChange={(event) => setRecoveryVictim(Number(event.target.value))} className="rounded-lg border border-amber-300 bg-white px-2 py-2 text-xs">
                          {detectionResult.deadlocked.map((index) => <option key={processes[index].id} value={index}>{processes[index].id}</option>)}
                        </select>
                        <button type="button" onClick={() => recoverProcess(detectionResult.deadlocked.includes(recoveryVictim) ? recoveryVictim : detectionResult.deadlocked[0], 'terminate')} className="rounded-lg bg-rose-600 px-3 py-2 text-xs font-bold text-white">{t('Terminate process', 'প্রসেস বন্ধ করুন')}</button>
                        <button type="button" onClick={() => recoverProcess(detectionResult.deadlocked.includes(recoveryVictim) ? recoveryVictim : detectionResult.deadlocked[0], 'preempt')} className="rounded-lg bg-amber-600 px-3 py-2 text-xs font-bold text-white">{t('Preempt / Rollback', 'রিসোর্স কেড়ে Rollback')}</button>
                      </div>
                    )}
                    {recoveryMessage && <p className="mt-2 text-xs font-semibold text-amber-900">{recoveryMessage}</p>}
                  </div>
                )}
              </div>
            </div>

            <div className="print-hide space-y-5 lg:col-span-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="mb-2 text-sm font-bold">{t('Wait-for Graph', 'Wait-for গ্রাফ')}</h2>
                <p className="mb-2 text-[11px] text-slate-500">{t('An edge Pᵢ → Pⱼ means Pᵢ waits for a resource held by Pⱼ.', 'Pᵢ → Pⱼ মানে Pᵢ, Pⱼ-এর resource-এর জন্য অপেক্ষা করছে।')}</p>
                <svg viewBox="0 0 360 260" className="w-full rounded-xl border border-dashed border-slate-200 bg-slate-50">
                  <defs><marker id="waitArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#64748b" /></marker><marker id="waitArrowDead" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#e11d48" /></marker></defs>
                  {waitEdges.map(([from, to, resource], index) => {
                    const point = (process: number) => {
                      const angle = (2 * Math.PI * process / Math.max(1, processes.length)) - Math.PI / 2;
                      return { x: 180 + 98 * Math.cos(angle), y: 130 + 88 * Math.sin(angle) };
                    };
                    const start = point(from);
                    const end = point(to);
                    const parallelEdges = waitEdges.filter(([edgeFrom, edgeTo]) => edgeFrom === from && edgeTo === to);
                    const parallelIndex = parallelEdges.findIndex((edge) => edge[2] === resource);
                    const lane = parallelIndex - (parallelEdges.length - 1) / 2;
                    const curveOffset = parallelEdges.length === 1 ? 18 : lane * 36;
                    const dx = end.x - start.x;
                    const dy = end.y - start.y;
                    const length = Math.max(1, Math.hypot(dx, dy));
                    const controlX = (start.x + end.x) / 2 - (dy / length) * curveOffset;
                    const controlY = (start.y + end.y) / 2 + (dx / length) * curveOffset;
                    const cycle = detectionResult.deadlocked.includes(from) && detectionResult.deadlocked.includes(to);
                    return <path key={`${from}-${to}-${resource}-${index}`} d={`M ${start.x} ${start.y} Q ${controlX} ${controlY} ${end.x} ${end.y}`} fill="none" stroke={cycle ? '#e11d48' : '#64748b'} strokeWidth={cycle ? 3 : 1.7} strokeLinecap="round" markerEnd={cycle ? 'url(#waitArrowDead)' : 'url(#waitArrow)'} />;
                  })}
                  {processes.map((process, index) => {
                    const angle = (2 * Math.PI * index / Math.max(1, processes.length)) - Math.PI / 2;
                    const x = 180 + 98 * Math.cos(angle);
                    const y = 130 + 88 * Math.sin(angle);
                    const deadlocked = detectionResult.deadlocked.includes(index);
                    return <g key={process.id}><circle cx={x} cy={y} r="20" fill={processColor(process.id)} stroke={deadlocked ? '#e11d48' : 'white'} strokeWidth={deadlocked ? 5 : 2} /><text x={x} y={y + 4} textAnchor="middle" fill={process.id === 'P3' ? '#111827' : 'white'} fontSize="10" fontWeight="bold">{process.id}</text></g>;
                  })}
                </svg>
                <div className="mt-2 flex flex-wrap gap-2">
                  {processes.map((process,index)=><span key={process.id} className={`rounded-full px-2 py-1 text-[10px] font-bold ${process.id === 'P3' ? 'text-slate-900' : 'text-white'} ${detectionResult.deadlocked.includes(index) ? 'ring-2 ring-rose-500' : ''}`} style={{ backgroundColor: processColor(process.id) }}>{process.id}</span>)}
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <h2 className="mb-2 text-sm font-bold">{t('Resource Allocation Graph', 'রিসোর্স বরাদ্দ গ্রাফ (RAG)')}</h2>
                <div className="mb-2 flex gap-3 text-[10px] text-slate-500"><span>━━ {t('Allocated', 'বরাদ্দ')}</span><span>┄┄ {t('Requesting', 'অনুরোধ')}</span></div>
                <svg viewBox={`0 0 480 ${Math.max(260, processes.length * 52)}`} className="w-full rounded-xl border border-dashed border-slate-200 bg-slate-50">
                  <defs><marker id="ragArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8 Z" fill="#475569" /></marker></defs>
                  {processes.flatMap((process, processIndex) => activeResources.flatMap((_resource, resourceIndex) => {
                    const yProcess = 28 + processIndex * 48;
                    const yResource = 35 + resourceIndex * (Math.max(1, processes.length) * 48 / activeResources.length);
                    const allocated = process.allocation[resourceIndex] || 0;
                    const requested = detectionRequests[processIndex]?.[resourceIndex] || 0;
                    return [
                      allocated > 0 ? <g key={`a-${processIndex}-${resourceIndex}`}><line x1="385" y1={yResource} x2="95" y2={yProcess} stroke="#475569" strokeWidth="1.5" markerEnd="url(#ragArrow)" />{allocated > 1 && <text x="235" y={(yResource+yProcess)/2-4} textAnchor="middle" fontSize="10" fill="#334155">{allocated}</text>}</g> : null,
                      requested > 0 ? <g key={`r-${processIndex}-${resourceIndex}`}><line x1="95" y1={yProcess} x2="385" y2={yResource} stroke="#7c3aed" strokeWidth="1.5" strokeDasharray="5 4" markerEnd="url(#ragArrow)" />{requested > 1 && <text x="245" y={(yResource+yProcess)/2+10} textAnchor="middle" fontSize="10" fill="#6d28d9">{requested}</text>}</g> : null,
                    ];
                  }))}
                  {processes.map((process,index)=>{const y=28+index*48;return <g key={process.id}><circle cx="75" cy={y} r="19" fill={processColor(process.id)}/><text x="75" y={y+4} fill={process.id==='P3'?'#111827':'white'} textAnchor="middle" fontSize="10" fontWeight="bold">{process.id}</text></g>;})}
                  {activeResources.map((resource,index)=>{const y=35+index*(Math.max(1,processes.length)*48/activeResources.length);const total=processes.reduce((sum,process)=>sum+(process.allocation[index]||0),available[index]||0);return <g key={resource.short}><rect x="385" y={y-17} width="72" height="34" rx="5" fill="white" stroke="#334155" strokeWidth="2"/><text x="421" y={y+4} textAnchor="middle" fontSize="10" fontWeight="bold">{resource.short} ×{total}</text></g>;})}
                </svg>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'quiz' && (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div><h2 className="text-base font-bold">{t('Banker’s Algorithm Quiz', 'Banker’s Algorithm কুইজ')}</h2><p className="mt-1 text-xs text-slate-500">{t('Calculate Need yourself; it is hidden. Any valid safe sequence is accepted.', 'Need নিজে হিসাব করুন; এটি দেখানো হয়নি। যেকোনো valid sequence গ্রহণযোগ্য।')}</p></div>
              <div className="flex items-center gap-3"><span className="rounded-lg bg-indigo-50 px-3 py-2 font-mono text-sm font-bold text-indigo-700">{quizScore.correct}/{quizScore.total}</span><button type="button" onClick={generateQuiz} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-bold text-white">{t('New Question', 'নতুন প্রশ্ন')}</button></div>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {(['allocation', 'max'] as const).map((field) => (
                <div key={field} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                  <h3 className="mb-3 text-sm font-bold">{field === 'allocation' ? t('Allocation', 'বরাদ্দ') : t('Max', 'সর্বোচ্চ দাবি')}</h3>
                  <div className="overflow-x-auto"><table className="w-full text-center text-xs"><thead><tr><th>P</th>{['A','B','C'].map((resource)=><th key={resource}>{resource}</th>)}</tr></thead><tbody>
                    {quizProcesses.map((process)=><tr key={process.id} className="border-t border-slate-100"><th className="py-2 text-left"><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{backgroundColor:processColor(process.id)}}/>{process.id}</th>{process[field].map((value,resource)=><td key={resource} className="py-2 font-mono">{value}</td>)}</tr>)}
                  </tbody></table></div>
                </div>
              ))}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><h3 className="mb-3 text-sm font-bold">{t('Available', 'উপলভ্য')}</h3><div className="flex gap-2">{quizAvailable.map((value,index)=><div className="flex-1 rounded-lg bg-indigo-50 p-3 text-center" key={index}><div className="text-xs text-slate-500">{['A','B','C'][index]}</div><div className="font-mono text-xl font-extrabold text-indigo-700">{value}</div></div>)}</div></div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                {quizProcesses.map((process)=><button type="button" key={process.id} disabled={quizSequence.includes(process.id)} onClick={()=>{setQuizSequence((previous)=>[...previous,process.id]);setQuizFeedback('');}} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold disabled:opacity-40"><span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:processColor(process.id)}}/>{process.id}</button>)}
                <button type="button" onClick={()=>setQuizSequence((previous)=>previous.slice(0,-1))} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold">{t('Undo', 'পেছনে')}</button>
              </div>
              <div className="mb-3 min-h-11 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 font-mono text-sm font-bold text-indigo-700">{quizSequence.join(' → ') || t('Select processes to build your sequence', 'sequence তৈরিতে process নির্বাচন করুন')}</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={()=>checkQuizSequence(false)} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white">{t('Check Sequence', 'Sequence যাচাই')}</button>
                <button type="button" onClick={()=>checkQuizSequence(true)} className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700">{t('No Safe Sequence', 'Safe sequence নেই')}</button>
              </div>
              {quizFeedback && <div className={`mt-3 rounded-lg p-3 text-xs font-bold ${quizFeedback.startsWith('Correct') || quizFeedback.startsWith('সঠিক') ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{quizFeedback}</div>}
            </div>
          </section>
        )}

        <section className="print-hide grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="mb-2 text-sm font-bold">{t('Theory & Viva', 'থিওরি ও ভাইভা')}</h2>
            <ul className="space-y-2 pl-5 text-xs leading-relaxed text-slate-600">
              <li><b>Need = Max − Allocation</b></li>
              <li>{t('Safety: find an order where each process Need ≤ Work, then release its Allocation.', 'Safety: এমন ক্রম বের করুন যেখানে Need ≤ Work, তারপর Allocation ফেরত দিন।')}</li>
              <li>{t('Request: Request ≤ Need and Request ≤ Available; tentatively allocate, then grant only if the new state is safe.', 'Request: Request ≤ Need এবং Request ≤ Available; অস্থায়ী বরাদ্দের পর state safe হলেই অনুমোদন।')}</li>
              <li>{t('Detection uses Request ≤ Work and releases Allocation when a process finishes.', 'Detection-এ Request ≤ Work হলে process শেষ করে Allocation ফেরত দিন।')}</li>
              <li>{t('Deadlock conditions: Mutual exclusion, Hold and wait, No preemption, Circular wait.', 'ডেডলকের শর্ত: Mutual exclusion, Hold and wait, No preemption, Circular wait।')}</li>
              <li>Complexity: O(m × n²)</li>
              <li><b>{t('Viva:', 'ভাইভা:')}</b> {t('Does unsafe always mean deadlocked? No; it means no guaranteed safe completion order.', 'Unsafe মানেই কি deadlock? না; safe completion-এর নিশ্চয়তা নেই।')}</li>
              <li><b>{t('Viva:', 'ভাইভা:')}</b> {t('What is a safe sequence? An order in which every process can finish and release resources.', 'Safe sequence কী? যে ক্রমে প্রতিটি process resource পেয়ে শেষ হতে পারে।')}</li>
              <li><b>{t('Viva:', 'ভাইভা:')}</b> {t('What is the role of Available? It stores currently free resource instances.', 'Available-এর কাজ কী? বর্তমানে ফাঁকা resource instance-এর সংখ্যা।')}</li>
              <li><b>{t('Viva:', 'ভাইভা:')}</b> {t('How can deadlock be recovered? Terminate a victim or preempt resources and roll it back.', 'Deadlock কীভাবে recover করবেন? Victim terminate বা resource preempt করে rollback।')}</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-bold">C Code · Banker’s Safety Algorithm</h2><button type="button" onClick={() => navigator.clipboard.writeText(C_CODE).then(() => showToast(t('C code copied', 'C code কপি হয়েছে'))).catch(() => showToast(t('Clipboard access denied', 'Clipboard access পাওয়া যায়নি')))} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-bold">{t('Copy C Code', 'C Code কপি')}</button></div>
            <pre className="max-h-64 overflow-auto rounded-xl bg-slate-950 p-3 text-[10px] leading-relaxed text-slate-100"><code>{C_CODE}</code></pre>
          </div>
        </section>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => {
            const result = activeTab === 'detection'
              ? [
                ...detectionResult.steps.map((step, index) => `${index + 1}. ${language === 'bn' ? translateStep(step.message, language) : step.message}`),
                detectionResult.deadlocked.length
                  ? `${t('Deadlock:', 'ডেডলক:')} ${detectionResult.deadlocked.map((index) => processes[index].id).join(', ')}`
                  : t('No deadlock.', 'কোনো ডেডলক নেই।'),
              ].join('\n')
              : [
                ...steps.map((step, index) => `${index + 1}. ${translateStep(step.message, language)}\n   ${translateStep(step.detail, language)}`),
                allSafeData.sequences.length
                  ? `${t('Safe sequence:', 'নিরাপদ ক্রম:')} ${allSafeData.sequences[0].join(' → ')}`
                  : `${t('Unsafe state. Blocked:', 'অনিরাপদ অবস্থা। আটকে আছে:')} ${runQuickSafetyCheck(processes, available).blocked.join(', ')}`,
              ].join('\n');
            navigator.clipboard.writeText(result).then(() => showToast(t('Result copied', 'ফলাফল কপি হয়েছে'))).catch(() => showToast(t('Clipboard access denied', 'Clipboard access পাওয়া যায়নি')));
          }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700">{t('Copy Result', 'ফলাফল কপি')}</button>
          <button type="button" onClick={() => window.print()} className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white">{t('Print / PDF', 'প্রিন্ট / PDF')}</button>
        </div>
      </main>
      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">University of Frontier Technology, Bangladesh · CSE-204 Operating Systems Lab</footer>
    </div>
  );
}