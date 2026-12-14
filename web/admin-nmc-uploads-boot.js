// ADR-241: shows the NMC uploads on the Import page to Admins only. The server checks Admin
// on every upload route as before; this read only decides whether the section is shown.
import { mountNmcUploads } from '/web/admin-nmc-uploads.js';
import { resolveAdminAccess } from '/web/navigation-access.js';
import { createSupabaseAuth } from '/src/adapters/supabase-auth.js';
import { createCloudOwner } from '/src/adapters/cloud-owner.js';
import { createCloudReview } from '/src/adapters/cloud-review.js';
import { cloudConfig } from '/web/cloud-config.js';

const section = document.querySelector('#nmc-uploads');
const root = section?.querySelector('#nmc-uploads-body');
const auth = createSupabaseAuth(cloudConfig);
if (section && root && auth.currentUser()) {
  const review = createCloudReview({ ...cloudConfig, auth });
  resolveAdminAccess(() => review.me()).then(granted => {
    if (!granted) return;
    const owner = createCloudOwner({ ...cloudConfig, auth });
    mountNmcUploads({
      root,
      stageBatch: batch => owner.stageConceptBatch(batch),
      stagePrerequisites: (links, source) => owner.stagePrerequisiteDrafts(links, source),
      stageParents: (links, source) => owner.stageParentDrafts(links, source)
    });
    section.hidden = false;
  });
}
