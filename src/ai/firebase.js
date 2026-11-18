import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import { noteSchema } from '../core/note';
import { PROMPT } from './read';
export const CLOUD_MODEL = import.meta.env.VITE_CLOUD_MODEL ?? 'gemini-3.5-flash-lite';
const EXPECTED = {
    expectedInputs: [{ type: 'text', languages: ['en'] }, { type: 'image' }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
};
let ai;
const aiFor = (app) => (ai ??= getAI(app, { backend: new GoogleAIBackend() }));
function model(app, mode, signal) {
    return getGenerativeModel(aiFor(app), {
        mode,
        onDeviceParams: {
            createOptions: EXPECTED,
            // `signal` is passed straight through to Chrome's session.prompt, which stops a runaway answer.
            promptOptions: { responseConstraint: noteSchema(), ...(signal ? { signal } : {}) },
        },
        inCloudParams: {
            model: CLOUD_MODEL,
            generationConfig: { responseMimeType: 'application/json', responseJsonSchema: noteSchema() },
        },
    });
}
function asModel(app, mode) {
    return {
        async read(image, signal) {
            const r = await model(app, mode, signal).generateContent([PROMPT, { type: 'inlineData', inlineData: { mimeType: image.mimeType, data: image.base64 } }], { signal });
            return { text: r.response.text(), source: String(r.response.inferenceSource ?? (mode === InferenceMode.ONLY_IN_CLOUD ? 'in_cloud' : 'on_device')) };
        },
    };
}
/** Never falls back to the cloud: a photo that cannot be read here is escalated by rule, with consent. */
export const deviceModel = (app) => asModel(app, InferenceMode.ONLY_ON_DEVICE);
export const cloudModel = (app) => asModel(app, InferenceMode.ONLY_IN_CLOUD);
const TEXT_ONLY = {
    expectedInputs: [{ type: 'text', languages: ['en'] }],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
};
/** Text steps (reading clerk notes, checking claims). Schema is per call, so the model is built per call. */
export function textModel(app, mode = InferenceMode.ONLY_ON_DEVICE) {
    return {
        async generate(prompt, schema, signal) {
            const m = getGenerativeModel(aiFor(app), {
                mode,
                onDeviceParams: { createOptions: TEXT_ONLY, promptOptions: { responseConstraint: schema, signal } },
                inCloudParams: { model: CLOUD_MODEL, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } },
            });
            const r = await m.generateContent(prompt, { signal });
            return { text: r.response.text(), source: String(r.response.inferenceSource ?? (mode === InferenceMode.ONLY_IN_CLOUD ? 'in_cloud' : 'on_device')) };
        },
    };
}
export { InferenceMode };
/** Whether this browser can read text on the device, without starting a download. */
export async function textDeviceStatus() {
    const lm = globalThis.LanguageModel;
    if (!lm)
        return 'unavailable';
    try {
        return (await lm.availability(TEXT_ONLY));
    }
    catch {
        return 'unavailable';
    }
}
/** Must run from a click: Chrome only downloads the model after a user gesture. */
export async function prepareTextDevice(app, onProgress) {
    await getGenerativeModel(aiFor(app), { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: TEXT_ONLY } }).initializeDeviceModel(onProgress);
}
/** Whether this browser can read photos on the device, without starting a download. */
export async function deviceStatus() {
    const lm = globalThis.LanguageModel;
    if (!lm)
        return 'unavailable';
    try {
        return (await lm.availability(EXPECTED));
    }
    catch {
        return 'unavailable';
    }
}
/** Must run from a click: Chrome only downloads the model after a user gesture. */
export async function prepareDevice(app, onProgress) {
    await model(app, InferenceMode.ONLY_ON_DEVICE).initializeDeviceModel(onProgress);
}
