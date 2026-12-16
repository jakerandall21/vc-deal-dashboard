import { createHash } from "node:crypto";
import { searches } from "./questions.mjs";

// Several products are defensible positives on a second screen. Assign these
// before inspecting any ranking. Indices here are one-based query/product.
const cross = {
  12:["28.1","28.2","28.3","28.4","28.5"],
  21:["1.4"],
  28:["12.3"],
};
export const probes = {
  1:"automating claims for insurance carriers",
  3:"surgical robotics",
  5:"robots handling goods in warehouses",
  10:"detecting cyber threats",
  12:"merchant payment processors",
  13:"discovering new drugs",
  21:"insurtech software",
  24:"EV chargers",
  25:"LLMs",
  27:"construction industry software",
};
const hash=(s)=>createHash("sha256").update(s).digest("hex").slice(0,10);
export const labels=new Map();
export const corpus=searches.flatMap((row,index)=>{
  const [query,...descs]=row;
  const [grade,neg]=descs.splice(-2);
  const expected=descs.map((_,i)=>[index+1,i+1].join("."));
  labels.set(query,new Set([...expected,...(cross[index+1]||[])]));
  return [...descs,neg].map((desc,i)=>{
    const label=(index+1)+"."+(i+1),id=hash(label), finance=i===5&&grade==="F";
    return {
      id,companyId:id,company:"Co "+id,date:"2025-03-05",m:2,size:100+(parseInt(id.slice(0,4),16)%500),
      desc: finance?"Provider of consumer services.":desc,
      synopsis: finance?desc:null,
      verticals:null,spaces:null,keywords:null,leads:null,investors:null,
    };
  });
}).sort((a,b)=>a.id.localeCompare(b.id));
const index=new Map(searches.flatMap((row,i)=>row.slice(1,7).map((_,j)=>{
  const label=(i+1)+"."+(j+1);
  return [hash(label),label];
})));
export const identify=(id)=>index.get(id);

// Score the result IDs alone. No method label, score, or product name reaches this judge.
export function score(query,ids) {
  const unique = new Set();
  const credits=Array.from({length:5},(_,i)=>{
    const id=ids[i];
    if(!id||unique.has(id))return 0;
    unique.add(id);
    return Number(labels.get(query).has(identify(id)));
  });
  const dcg=weights=>weights.reduce((sum,value,i)=>sum+value/Math.log2(i+2),0);
  return {supported:credits.reduce((n,k)=>n+k,0),ndcg:dcg(credits)/dcg([1,1,1,1,1]),credits};
}
