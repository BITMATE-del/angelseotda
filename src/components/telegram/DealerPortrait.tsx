// Crops in the same three-panel photograph as the lobby, ordered by game.
const centers=["9.15%","48.2%","91.3%"];
export function DealerPortrait({game,custom}:{game:number;custom?:string}){
 return <i aria-hidden="true" className="ar-portrait" style={{backgroundPositionX:centers[game]}}>
 {custom&&<img alt="" referrerPolicy="no-referrer" src={custom} onError={e=>{e.currentTarget.hidden=true}} key={custom}/>}
 </i>
}