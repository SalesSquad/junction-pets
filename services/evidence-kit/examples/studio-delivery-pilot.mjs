// Read actual synthetic Studio download responses and exact current task readbacks.
import {readFile} from 'node:fs/promises';
import {prepareClientDeliveryDraft} from '../components/studio-delivery.mjs';
const input=JSON.parse(await readFile(process.argv[2],'utf8'));
const decode=({base64,...rest})=>({...rest,downloadBytes:new Uint8Array(Buffer.from(base64,'base64'))});
const result=await prepareClientDeliveryDraft({...input,replay:decode(input.replay),evidence:decode(input.evidence)});
const file=({contents,...f})=>({...f,base64:Buffer.from(contents).toString('base64')});
console.log(JSON.stringify({authority:result.authority,files:result.files.map(file),ownerManifest:file(result.ownerManifest),rows:result.rows},null,2));
