// Owner-only private inspection, not an immutable media authority or approval.
// The caller pins the question identity/version and exact slot, then rechecks after R2 I/O.
import {ASSET_PATH, objectKey,checkImageUpload,MAX_IMAGE_BYTES} from '../domain/recalled-images.js';
export async function verifiedOwnerMedia({resolve,bucket,stale,unavailable}) {
 const before=await resolve();
 if(!before||!ASSET_PATH.test(before.path)||before.key!==objectKey(before.path)||!/^[0-9a-f]{64}$/.test(before.sha)||!Number.isSafeInteger(before.size)||before.size<1||before.size>MAX_IMAGE_BYTES||!/^image\/(png|jpeg|webp|gif)$/.test(before.mime))stale();
 if(!bucket)unavailable();
 const stored=await bucket.get(before.key);
 if(!stored||stored.size!==before.size)stale();
 const bytes=new Uint8Array(await stored.arrayBuffer());
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(bytes.length!==before.size||digest!==before.sha||checkImageUpload(before.path,bytes,{anyType:true}).mimeType!==before.mime)stale();
 const after=await resolve();
 if(JSON.stringify(after)!==JSON.stringify(before))stale();
 return {bytes,mime:before.mime,sha256:digest};
}
