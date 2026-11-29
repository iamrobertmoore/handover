// The app's one Firebase app. Cloud calls carry an App Check token; on-device calls never leave the browser.
import { initializeApp } from 'firebase/app';
import { startAppCheck } from '../ai/appcheck';
import { CLOUD_MODEL, deviceStatus, imageModel, InferenceMode, prepareTextDevice, textDeviceAnswers, textDeviceStatus, textModel } from '../ai/firebase';
import { gateSchema, readSchema } from '../import/photo-report';

export const app = initializeApp({
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? 'on-device-only',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? 'on-device-only',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '1:0:web:0',
});
startAppCheck(app);

export const onDevice = textModel(app, InferenceMode.ONLY_ON_DEVICE);
export const inCloud = textModel(app, InferenceMode.ONLY_IN_CLOUD);
/** The photo check's one question, one photo at a time. */
export const onDeviceImages = imageModel(app, InferenceMode.ONLY_ON_DEVICE);
export const inCloudImages = imageModel(app, InferenceMode.ONLY_IN_CLOUD);
/** Reading a photographed report page: the page check and the reads, on the device only. */
export const onDevicePageCheck = imageModel(app, InferenceMode.ONLY_ON_DEVICE, gateSchema);
export const onDevicePageRead = imageModel(app, InferenceMode.ONLY_ON_DEVICE, readSchema);
export { CLOUD_MODEL, textDeviceStatus, textDeviceAnswers, prepareTextDevice, deviceStatus as imageDeviceStatus };
