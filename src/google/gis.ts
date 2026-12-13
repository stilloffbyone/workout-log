import { SHEETS_SCOPE } from '../domain/config.ts';

export interface GoogleToken {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: GoogleToken) => void;
  error_callback?: () => void;
}

interface GoogleNamespace {
  accounts: {
    oauth2: {
      initTokenClient: (config: TokenClientConfig) => {
        requestAccessToken: (override?: { prompt?: string }) => void;
      };
    };
  };
}

declare global {
  interface Window {
    google?: GoogleNamespace;
  }
}

let loading: Promise<void> | null = null;

export function ensureGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (!navigator.onLine) return Promise.reject(new Error('You are offline. Sign-in needs a connection.'));
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        loading = null;
        reject(new Error('Google sign-in failed to load.'));
      };
      document.head.appendChild(script);
    });
  }
  return loading;
}

export function requestAccessToken(clientId: string): Promise<{ token: string; expiresAt: number }> {
  return new Promise((resolve, reject) => {
    void ensureGis()
      .then(() => {
        const google = window.google;
        if (!google?.accounts?.oauth2) {
          reject(new Error('Google sign-in did not load.'));
          return;
        }
        const client = google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SHEETS_SCOPE,
          callback: (response) => {
            if (!response.access_token || response.error) {
              reject(new Error(response.error_description || response.error || 'Sign-in failed.'));
              return;
            }
            const seconds = response.expires_in ?? 3600;
            resolve({ token: response.access_token, expiresAt: Date.now() + Math.max(30, seconds - 60) * 1000 });
          },
          error_callback: () => reject(new Error('Sign-in was canceled.')),
        });
        client.requestAccessToken({ prompt: '' });
      })
      .catch(reject);
  });
}
