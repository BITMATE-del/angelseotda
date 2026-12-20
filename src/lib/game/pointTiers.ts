// All values are whole, non-redeemable game points. Only a floor is accepted from clients.
export const floors=[100000,300000,1000000,5000000] as const;
export function pointTier(game:number,floor:unknown){
 const index=floors.findIndex(v=>v===floor);
 if(index<0||!Number.isInteger(game)||game<0||game>4)throw Error("STALE");
 const minimum=floors[index]!,unit=minimum/1000;
 return {minimum,name:["브론즈","실버","골드","다이아"][index]!,
   ante:unit*[10,5,20,7,6][game]!,limit:unit*[110,100,20,100,100][game]!,
   perPoint:game>=3?unit:0};
}
export function flowerCosts(game:number,floor:unknown,results:number[],winner:number){
 const spec=pointTier(game,floor);
 if(game<3||results.length!==game-1||!Number.isInteger(winner)||winner< -1||winner>=results.length||
   !results.every(Number.isSafeInteger)||results.reduce((n,x)=>n+x,0)!==0||
   results.some((x,i)=>i===winner?x<=0:x>0))throw Error("STALE");
 return results.map(x=>winner<0?0:Math.min(spec.limit,spec.ante+Math.max(0,-x)*spec.perPoint));
}
