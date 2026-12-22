// Notifiche push di questo browser: supporto, attivazione e pulizia
import { registerPushDevice, removePushDevice } from './api';

// Chi le ha attivate su questo browser: se poi accede un'altra persona, non passano a lei
const OWNER_KEY = 'pushOwner';

export type PushState = 'on' | 'off' | 'denied' | 'ios-install' | 'unsupported';

const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const isIos = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

const currentSubscription = async () => {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return registration ? registration.pushManager.getSubscription() : null;
};

// Un'iscrizione vale solo per la chiave del server con cui è stata creata
const usesKey = (subscription: PushSubscription, publicKey: string) => {
  const key = subscription.options?.applicationServerKey;
  if (!key) return true;
  const encoded = btoa(String.fromCharCode(...new Uint8Array(key)));
  return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === publicKey;
};

export const getPushState = async (userId: string, publicKey: string): Promise<PushState> => {
  // Su iPhone e iPad le notifiche esistono solo per le app aggiunte alla schermata Home
  if (!isSupported()) return isIos() && !isInstalled() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (localStorage.getItem(OWNER_KEY) !== userId) return 'off';
  const subscription = await currentSubscription();
  return subscription && usesKey(subscription, publicKey) ? 'on' : 'off';
};

// Da chiamare direttamente dal tocco: Safari mostra la richiesta di permesso solo in quel caso
export const enablePush = async (userId: string, publicKey: string): Promise<boolean> => {
  if (await Notification.requestPermission() !== 'granted') return false;

  await navigator.serviceWorker.register('/sw.js');
  const { pushManager } = await navigator.serviceWorker.ready;
  let subscription = await pushManager.getSubscription();
  if (subscription && !usesKey(subscription, publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });

  await registerPushDevice(subscription.toJSON());
  localStorage.setItem(OWNER_KEY, userId);
  return true;
};

export const disablePush = async () => {
  const subscription = await currentSubscription();
  if (subscription) {
    await removePushDevice(subscription.endpoint);
    await subscription.unsubscribe();
  }
  localStorage.removeItem(OWNER_KEY);
};

// All'accesso: il browser può aver rinnovato l'iscrizione, o l'uscita averla tolta dal server
export const restorePushDevice = async (userId: string) => {
  if (!isSupported() || Notification.permission !== 'granted' || localStorage.getItem(OWNER_KEY) !== userId) return;
  const subscription = await currentSubscription();
  if (subscription) await registerPushDevice(subscription.toJSON());
};

// All'uscita: su questo browser i promemoria si fermano finché la stessa persona non rientra
export const releasePushDevice = async (token: string) => {
  if (!isSupported()) return;
  const subscription = await currentSubscription();
  if (subscription) await removePushDevice(subscription.endpoint, token);
};
