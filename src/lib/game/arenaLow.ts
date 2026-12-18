export const rank = (id:string) => Number(id)%13+1;
export const suit = (id:string) => Math.floor(Number(id)/13);
export const pip = (v:number) => " A23456789TJQK"[v] === "T" ? "10" : " A23456789TJQK"[v];

export function low(cards:string[]) {
  let keep:string[] = [], score = 0;
  for(let mask=1;mask<16;mask++){
    const part=cards.filter((_,i)=>mask & (1<<i));
    if(new Set(part.map(rank)).size!==part.length || new Set(part.map(suit)).size!==part.length) continue;
    const value=part.length*16384-part.reduce((n,c)=>n+2**rank(c),0);
    if(value>score){score=value;keep=part}
  }
  const ranks=keep.map(rank).sort((a,b)=>b-a).map(pip);
  return {score,keep,label:["","한 장","두 장","베이스","메이드"][keep.length]+" · "+ranks.join(" ")}
}

