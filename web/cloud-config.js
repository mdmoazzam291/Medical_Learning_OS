// Public browser configuration. The publishable key is intentionally non-secret.
export const cloudConfig = {
  projectUrl: 'https://iyapppmeieqhflnzslao.supabase.co',
  // API calls (ADR-178). Same as projectUrl until the D1 cutover switches it to the content Worker's origin.
  apiUrl: 'https://iyapppmeieqhflnzslao.supabase.co',
  publishableKey: 'sb_publishable_Iohyc6yoLk2vWb07YZfEjw_XmJJ3koE'
};
