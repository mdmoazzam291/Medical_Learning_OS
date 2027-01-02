// Visible presentation branding is separate from ADR-143 invisible trace marks.
// Caller supplies an independently checked, current, exact-version permission.
// This module cannot establish rights; no URL, origin label or learner toggle is authority.
const internal = new Set(['question','notes','illustration','pdf','video']);
const external = new Set(['diagnostic',...internal]);
const roles = new Set(['prompt','explanation','note','media','document','video']);
const textKinds = new Set(['question','notes']);
export function sagePlacement({versionRef,role,kind,approval,visible=true}={}) {
  if (visible!==true || typeof versionRef!=='string' || !versionRef || versionRef.trim()!==versionRef || !roles.has(role) ||
      !approval || typeof approval!=='object' || Array.isArray(approval) ||
      !['versionRef','role','kind','allowed','clear','alreadyMarked','sourceCreditsPreserved','current','firstParty','placement'].every(key=>Object.hasOwn(approval,key)) ||
      approval.versionRef!==versionRef || approval.role!==role || approval.kind!==kind ||
      approval.allowed!==true || approval.clear!==true || approval.alreadyMarked!==false ||
      approval.sourceCreditsPreserved!==true || approval.current!==true || approval.firstParty!==true) return null;
  if (approval.placement==='external' && external.has(kind)) return 'external';
  if (approval.placement!=='internal' || !internal.has(kind)) return null;
  if (textKinds.has(kind)) return kind;
  // The host reserves a blank decoration-only slot adjacent to the media.
  // No diagnostic/media pixels are ever changed or covered by this helper.
  return Object.hasOwn(approval,'reservedSpace') && approval.reservedSpace===true ? kind : null;
}
// Trusted renderer HTML only, NOT source text. Unknown permissions return it byte-for-byte.
// Do not wrap nested branded content. A display toggle never alters underlying content.
export function renderSageSurface(html, options) {
  if (typeof html!=='string') throw new TypeError('Expected host-rendered HTML');
  const placement=sagePlacement(options);
  if (!placement || /\sdata-sage-brand(?=[\s=/>])/i.test(html)) return html;
  if (placement==='external') return html+'<div class="sage-brand-external" data-sage-brand="external"><span class="sage-brand-logo" aria-hidden="true"></span><small>Medretica platform</small></div>';
  if (!textKinds.has(placement)) return html+'<div class="sage-brand-reserved" data-sage-brand="'+placement+'" aria-hidden="true"></div>';
  return '<div class="sage-brand-frame" data-sage-brand="'+placement+'"><div class="sage-brand-content">'+html+'</div></div>';
}
// View options are passed by a trusted host, not read from URL or content records.
// No current production projection supplies these receipts.
export function renderSageForHost(html,{versionRef,role,kind,brandAuthority,showBrand=true}={}) {
  const approval=brandAuthority instanceof Map ? brandAuthority.get(versionRef+':'+role) : undefined;
  return renderSageSurface(html,{versionRef,role,kind,approval,visible:showBrand});
}
