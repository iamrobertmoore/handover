// The only place the app talks to a model: Firebase AI Logic, hybrid inference.
// On-device reads use Gemini Nano in Chrome. The cloud model is reached only through `cloudModel`,
// which the UI calls after a party has consented for that photo.
import type { FirebaseApp } from 'firebase/app';
import { AgentPlatformBackend, getAI, getGenerativeModel, InferenceMode, type AI } from 'firebase/ai';
import { noteSchema } from '../core/note';
import { PROMPT, type PhotoModel } from './read';
import type { TextModel } from './text';
import { photoSchema, type ImageModel } from './photo-check';
import { checkedSource } from './route';

export const CLOUD_MODEL = import.meta.env.VITE_CLOUD_MODEL ?? 'gemini-3.5-flash-lite';

const EXPECTED = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }, { type: 'image' as const }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

let ai: AI | undefined;
// Cloud calls go to Gemini through Google Cloud's Agent Platform (Vertex AI) at the global location, billed to the
// project's Cloud billing account. On-device calls never leave Chrome whichever backend is named here.
const aiFor = (app: FirebaseApp) => (ai ??= getAI(app, { backend: new AgentPlatformBackend('global') }));

function model(app: FirebaseApp, mode: InferenceMode, signal?: AbortSignal) {
  return getGenerativeModel(aiFor(app), {
    mode,
    onDeviceParams: {
      createOptions: EXPECTED,
      // `signal` is passed straight through to Chrome's session.prompt, which stops a runaway answer.
      promptOptions: { responseConstraint: noteSchema(), ...(signal ? { signal } : {}) } as { responseConstraint: object },
    },
    inCloudParams: {
      model: CLOUD_MODEL,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: noteSchema() },
    },
  });
}

function asModel(app: FirebaseApp, mode: InferenceMode): PhotoModel {
  return {
    async read(image, signal) {
      const r = await model(app, mode, signal).generateContent([PROMPT, { type: 'inlineData', inlineData: { mimeType: image.mimeType, data: image.base64 } }], { signal });
      return { text: r.response.text(), source: checkedSource(mode === InferenceMode.ONLY_IN_CLOUD ? 'in_cloud' : 'on_device', r.response.inferenceSource) };
    },
  };
}

/** Never falls back to the cloud: a photo that cannot be read here is escalated by rule, with consent. */
export const deviceModel = (app: FirebaseApp) => asModel(app, InferenceMode.ONLY_ON_DEVICE);
export const cloudModel = (app: FirebaseApp) => asModel(app, InferenceMode.ONLY_IN_CLOUD);

const TEXT_ONLY = {
  expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
  expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
};

/** Text steps (reading clerk notes, checking claims). Schema is per call, so the model is built per call. */
export function textModel(app: FirebaseApp, mode: InferenceMode = InferenceMode.ONLY_ON_DEVICE): TextModel {
  return {
    async generate(prompt, schema, signal) {
      const m = getGenerativeModel(aiFor(app), {
        mode,
        onDeviceParams: { createOptions: TEXT_ONLY, promptOptions: { responseConstraint: schema, signal } as { responseConstraint: object } },
        inCloudParams: { model: CLOUD_MODEL, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema as Record<string, unknown> } },
      });
      const r = await m.generateContent(prompt, { signal });
      return { text: r.response.text(), source: checkedSource(mode === InferenceMode.ONLY_IN_CLOUD ? 'in_cloud' : 'on_device', r.response.inferenceSource) };
    },
  };
}

export { InferenceMode };

/** Whether this browser can read text on the device, without starting a download. */
export async function textDeviceStatus(): Promise<DeviceStatus> {
  const lm = (globalThis as { LanguageModel?: { availability(o: object): Promise<string> } }).LanguageModel;
  if (!lm) return 'unavailable';
  try {
    return (await lm.availability(TEXT_ONLY)) as DeviceStatus;
  } catch {
    return 'unavailable';
  }
}

/** Whether Gemini Nano really answers here, not just reports itself available: some Chromium builds expose the API
 *  but only echo the prompt back. One tiny structured question; anything but the expected JSON counts as no. */
export async function textDeviceAnswers(timeoutMs = 20000): Promise<boolean> {
  const lm = (globalThis as { LanguageModel?: { create(o: object): Promise<{ prompt(p: string, o?: object): Promise<string>; destroy?(): void }> } }).LanguageModel;
  if (!lm) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const session = await lm.create(TEXT_ONLY);
    const schema = { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] };
    const answer = await Promise.race([
      session.prompt('Answer with ok set to true.', { responseConstraint: schema }),
      new Promise<string>((_, reject) => (timer = setTimeout(() => reject(new Error('timeout')), timeoutMs))),
    ]);
    session.destroy?.();
    return (JSON.parse(answer) as { ok?: unknown }).ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Must run from a click: Chrome only downloads the model after a user gesture. */
export async function prepareTextDevice(app: FirebaseApp, onProgress?: (fraction: number) => void) {
  await getGenerativeModel(aiFor(app), { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: TEXT_ONLY } }).initializeDeviceModel(onProgress);
}

export type DeviceStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

/** Whether this browser can read photos on the device, without starting a download. */
export async function deviceStatus(): Promise<DeviceStatus> {
  const lm = (globalThis as { LanguageModel?: { availability(o: object): Promise<string> } }).LanguageModel;
  if (!lm) return 'unavailable';
  try {
    return (await lm.availability(EXPECTED)) as DeviceStatus;
  } catch {
    return 'unavailable';
  }
}

/** Must run from a click: Chrome only downloads the model after a user gesture. */
export async function prepareDevice(app: FirebaseApp, onProgress?: (fraction: number) => void) {
  await model(app, InferenceMode.ONLY_ON_DEVICE).initializeDeviceModel(onProgress);
}

/** One photo and one narrow question, for the photo check. On the device by default; never falls back to the cloud. */
export function imageModel(app: FirebaseApp, mode: InferenceMode = InferenceMode.ONLY_ON_DEVICE, schema: () => Record<string, unknown> = photoSchema): ImageModel {
  return {
    async generate(prompt, image, signal) {
      const m = getGenerativeModel(aiFor(app), {
        mode,
        onDeviceParams: { createOptions: EXPECTED, promptOptions: { responseConstraint: schema(), signal } as { responseConstraint: object } },
        inCloudParams: { model: CLOUD_MODEL, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema() } },
      });
      const r = await m.generateContent([prompt, { type: 'inlineData', inlineData: { mimeType: image.mimeType, data: image.base64 } }], { signal });
      return { text: r.response.text(), source: checkedSource(mode === InferenceMode.ONLY_IN_CLOUD ? 'in_cloud' : 'on_device', r.response.inferenceSource) };
    },
  };
}
