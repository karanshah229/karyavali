import Constants from 'expo-constants';

export type AppEnv = 'dev' | 'prod';

/**
 * The Firebase environment this build was bundled for (APP_ENV in app.config.ts).
 * Anything other than an explicit "prod" is treated as dev, matching app.config.ts.
 */
export const APP_ENV: AppEnv = Constants.expoConfig?.extra?.appEnv === 'prod' ? 'prod' : 'dev';

export const FIREBASE_PROJECT_ID = `karyavali-${APP_ENV}`;

/** The web app's address (app.config.ts WEB_HOST); task links use it and open the phone app when it is installed. */
export const WEB_ORIGIN =
  APP_ENV === 'prod' ? 'https://karyavali.web.app' : 'https://karyavali-dev.web.app';

/** Region of the callable Cloud Functions (functions/src/config.ts REGION). */
export const FUNCTIONS_REGION = 'asia-south1';
