// ADR-249/ADR-251: boots the Founding Reviewer page (view and behaviour in reviewer-view.js).
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudStudy } from '/src/adapters/cloud-study.js';
import { cloudConfig } from '/web/cloud-config.js';
import { accountEntryHref } from '/web/auth-return.js';
import { mountReviewer } from '/web/reviewer-view.js';

const root = document.querySelector('#reviewer-app');
if (root) {
  const auth = createSupabaseAuth({ ...cloudConfig });
  const cloud = createCloudStudy({ ...cloudConfig, auth });
  mountReviewer({ root, cloud, getSession: () => auth.getSession(), signInHref: accountEntryHref('/web/reviewer.html'),
    loadImage: async (img) => {
      const src = URL.createObjectURL(await cloud.recalledImage(img.dataset.qv, img.dataset.role, Number(img.dataset.pos)));
      img.src = src;
      try { await img.decode(); }
      catch (error) { URL.revokeObjectURL(src); img.removeAttribute('src'); throw error; }
    } });
}
