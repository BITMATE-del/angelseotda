import { SUTDA_CARDS } from "@/data/sutdaCards";
import { rank,suit,pip } from "@/lib/game/arenaLow";
export function Face({id}:{id:string}){
  const card=SUTDA_CARDS.find(c=>c.id===id);
  if(card) return <img className="aa-face" src={card.assetUrl} alt={card.name}/>;
  const symbol="♠♥♣♦"[suit(id)];
  return <span className="aa-face" style={{color:suit(id)%2?"#ab2931":"#192336"}}>{pip(rank(id))}<b>{symbol}</b></span>
}

