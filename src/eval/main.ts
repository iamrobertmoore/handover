// Dev-only evaluation runner. Uses exactly the production reading path (prompt, schema, passes,
// time limit, escalation rules) so the published accuracy is the accuracy of the shipped code.
import { initializeApp } from 'firebase/app';
import { startAppCheck } from '../ai/appcheck';
import { CLOUD_MODEL, cloudModel, deviceModel, deviceStatus, InferenceMode, prepareDevice, textModel } from '../ai/firebase';
import { PROMPT, readPhoto } from '../ai/read';
import { noteSchema } from '../core/note';
import { pace, runText } from './text-run';
import { runPhotoCheck } from './photo-check-run';
import { runPairs, summarise, type Pair, type PairResult } from './pairs';
import pairsKey from './pairs-v1.json';
import { earlierPrompt } from '../ai/text';

declare global {
  interface Window {
    evalRun: { state: string; done: number; total: number; saved?: string };
  }
}

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'on-device-only',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'on-device-only',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:0:web:0',
};
const app = initializeApp(config);
startAppCheck(app);
const $ = (id: string) => document.getElementById(id) as HTMLInputElement;
const log = (s: string) => ($('log').textContent = s);
window.evalRun = { state: 'idle', done: 0, total: 0 };

async function toBase64(url: string, maxEdge = 768): Promise<string> {
  const bmp = await createImageBitmap(await (await fetch(url)).blob());
  const s = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const c = new OffscreenCanvas(Math.round(bmp.width * s), Math.round(bmp.height * s));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function sha256(text: string) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

$('prepare').onclick = async () => {
  log(`device status: ${await deviceStatus()}`);
  await prepareDevice(app, (f) => log(`downloading model ${(f * 100).toFixed(0)}%`));
  log(`device status: ${await deviceStatus()}`);
  window.evalRun.state = 'ready';
};

$('run').onclick = async () => {
  const set = $('set').value.trim();
  const mode = $('mode').value as 'device' | 'cloud';
  const model = mode === 'device' ? deviceModel(app) : cloudModel(app);
  const files = ((await (await fetch(`/eval-data/${set}/photos/`)).json()) as string[]).filter((f) => /\.(jpe?g|png)$/i.test(f));
  window.evalRun = { state: 'running', done: 0, total: files.length };
  const results = [];
  for (const f of files) {
    await pace(mode);
    log(`${mode}: ${window.evalRun.done + 1}/${files.length} ${f}`);
    const read = await readPhoto(model, { base64: await toBase64(`/eval-data/${set}/photos/${f}`), mimeType: 'image/jpeg' }, { passes: mode === 'device' ? 2 : 1 });
    results.push({ photo: f, passes: read.passes, escalate: read.decision.escalate, reasons: read.decision.reasons, merged: Object.fromEntries(read.decision.merged) });
    window.evalRun.done++;
  }
  const out = { set, mode, cloudModel: mode === 'cloud' ? CLOUD_MODEL : null, at: new Date().toISOString(), ua: navigator.userAgent, promptSha256: await sha256(PROMPT + JSON.stringify(noteSchema())), results };
  const name = `${set}/results-${mode}-${out.at.replace(/[:.]/g, '-')}.json`;
  await fetch(`/eval-data/${name}`, { method: 'POST', body: JSON.stringify(out, null, 1) });
  window.evalRun = { ...window.evalRun, state: 'done', saved: name };
  log(`done: ${files.length} photos, saved ${name}`);
};

$('runText').onclick = async () => {
  const mode = $('mode').value as 'device' | 'cloud';
  window.evalRun = { state: 'running', done: 0, total: 0 };
  const set = $('set').value.trim();
  const out = await runText(app, mode, (s) => log(s), set);
  const h = await sha256(out.promptSig);
  const name = `${set}/results-${mode}-${out.at.replace(/[:.]/g, '-')}.json`;
  await fetch(`/eval-data/${name}`, { method: 'POST', body: JSON.stringify({ ...out, promptSha256: h }, null, 1) });
  window.evalRun = { state: 'done', done: out.notes.length + out.claims.length, total: out.notes.length + out.claims.length, saved: name };
  log(`done, saved ${name}`);
};

$('runPhotoCheck').onclick = async () => {
  const mode = $('mode').value as 'device' | 'cloud';
  window.evalRun = { state: 'running', done: 0, total: 0 };
  const set = $('set').value.trim();
  const variant = (document.getElementById('variant') as HTMLSelectElement | null)?.value === 'describe' ? 'describe' : 'ask';
  const out = await runPhotoCheck(app, mode, (s) => log(s), set, variant);
  const name = `${set}/photo-check-${variant}-${mode}-${out.at.replace(/[:.]/g, '-')}.json`;
  await fetch(`/eval-data/${name}`, { method: 'POST', body: JSON.stringify(out, null, 1) });
  window.evalRun = { state: 'done', done: out.results.length, total: out.results.length, saved: name };
  log(`done, saved ${name}`);
};

// The public synthetic key (src/eval/pairs-v1.json), through the app's own line check. Results are saved to the
// private eval folder and copied into src/eval/pairs-results/ by hand once checked.
$('runPairs').onclick = async () => {
  const mode = $('mode').value as 'device' | 'cloud';
  const pairs = pairsKey.pairs as Pair[];
  window.evalRun = { state: 'running', done: 0, total: pairs.length };
  const model = textModel(app, mode === 'device' ? InferenceMode.ONLY_ON_DEVICE : InferenceMode.ONLY_IN_CLOUD);
  // A dev-server reload mid-run (another edit) must not lose the answers so far: each result is kept as it comes.
  const slot = `pairs-v1-${mode}`;
  const kept = JSON.parse(localStorage.getItem(slot) ?? '[]') as PairResult[];
  window.evalRun.done = kept.length;
  const { results, sent } = await runPairs(pairs, model, mode === 'device' ? 'on_device' : 'cloud', (s) => {
    log(s);
    window.evalRun.done++;
  }, () => pace('cloud'), kept, (r) => localStorage.setItem(slot, JSON.stringify(r)));
  // Keep the key's order, whatever order an interrupted run left them in.
  results.sort((a, b) => a.id.localeCompare(b.id));
  const at = new Date().toISOString();
  const out = {
    key: 'pairs-v1', mode, cloudModel: mode === 'cloud' ? CLOUD_MODEL : null, at, ua: navigator.userAgent, resumedFrom: kept.length,
    charactersSentThisSession: sent, promptSha256: await sha256(earlierPrompt('CLAIM', 'ITEM', [])), summary: summarise(results), results,
  };
  const name = `pairs/results-${mode}-${at.replace(/[:.]/g, '-')}.json`;
  await fetch(`/eval-data/${name}`, { method: 'POST', body: JSON.stringify(out, null, 1) });
  (window as unknown as { pairsOut: typeof out }).pairsOut = out;
  window.evalRun = { state: 'done', done: pairs.length, total: pairs.length, saved: name };
  localStorage.removeItem(slot);
  log(`done: ${JSON.stringify(out.summary.counts)}, saved ${name}`);
};
