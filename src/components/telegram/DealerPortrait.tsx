// Face centers in the two lobby images, ordered by game.
const centers=["9.15%","48.2%","91.3%","13.5%","88.5%","60%"];
export function DealerPortrait({game,custom}:{game:number;custom?:string}){
 return <i aria-hidden="true" className="ar-portrait" data-host={game} style={{backgroundPositionX:centers[game]}}>
 {custom&&<img alt="" referrerPolicy="no-referrer" src={custom} onError={e=>{e.currentTarget.hidden=true}} key={custom}/>}
 </i>
}
