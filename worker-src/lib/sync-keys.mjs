// Both ends enforce the same boundary. Never mix browser records and shared settings.
const system=new Set(['equora:google-auto-signin','samatva:cloud-dirty','samatva:local-write-at','samatva:cloud-rev']);
const local=/^samatva:(?:ticker-cache|conviction:position|emerging:(?:paper|pins))(?::|$)/i;
const secret=/(?:api[-_:]?key|token|secret|password|credential|kite|upstox|fyers|authorization|bearer)/i;
export function isBrowserOnly(key){
 return system.has(key)||local.test(key)||secret.test(key);
}
export function hasPrivateFields(value){
 if(typeof value!=='string'||!value.includes('"'))return false;
 return /"(?:access[_-]?token|refresh[_-]?token|api[_-]?(?:key|secret)|password|authorization|client[_-]?secret|broker[_-]?token)"\s*:/i.test(value);
}