import type { Translation } from '@/i18n/catalog';

import type { UpdateStrings } from './strings';

/** Hindi (Devanagari). Missing keys fall back to English. */
export const hi: Translation<UpdateStrings> = {
  title: 'अपडेट तैयार है',
  body: 'यह अपडेट एक ज़रूरी समस्या ठीक करता है। ऐप फिर से शुरू होने में कुछ सेकंड लगते हैं।',
  restart: 'अभी फिर से शुरू करें',
  later: 'बाद में',
};
