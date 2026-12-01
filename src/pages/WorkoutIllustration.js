// Original local SVG illustrations. Schematic, not anatomical or photographic.
// Coordinates represent a simplified figure in start/end poses, with equipment when needed.
// [head, shoulder, hip, elbow, hand, knee, foot] in side view.
const standing = [[65,21],[65,37],[65,76],[68,58],[68,76],[65,103],[65,132]];
const poses = {
 squat: {a:standing,b:[[48,45],[53,61],[77,92],[37,67],[24,70],[42,105],[46,132]], view:'side'},
 pushup: {a:[[24,64],[36,77],[85,98],[35,105],[35,132],[112,114],[135,132]],b:[[24,93],[36,105],[85,115],[51,114],[35,132],[112,123],[135,132]],view:'side'},
 bridge: {a:[[19,119],[36,126],[80,127],[51,130],[65,132],[106,87],[127,132]],b:[[19,119],[36,126],[80,91],[51,130],[65,132],[106,87],[127,132]],view:'side'},
 plank: {a:[[25,78],[37,91],[86,111],[37,131],[64,131],[112,122],[137,132]],b:[[25,78],[37,91],[86,111],[37,131],[64,131],[112,122],[137,132]],view:'side'},
 split: {a:[[70,21],[70,37],[70,76],[75,57],[75,76],[43,104],[26,132]],b:[[70,47],[70,63],[70,96],[74,79],[74,96],[40,98],[26,132]],view:'side',farA:[[70,76],[102,103],[115,132]],farB:[[70,96],[92,126],[115,132]]},
 calf: {a:standing,b:[[65,11],[65,27],[65,66],[68,48],[68,66],[65,94],[65,122]],view:'side',tiptoe:true},
 row: {a:[[24,40],[40,48],[87,79],[43,76],[46,104],[76,105],[80,132]],b:[[24,40],[40,48],[87,79],[66,42],[69,68],[76,105],[80,132]],view:'side',weights:true},
 press: {a:[[20,119],[37,125],[79,127],[37,103],[37,77],[105,91],[126,132]],b:[[20,119],[37,125],[79,127],[61,122],[61,96],[105,91],[126,132]],view:'side',weights:true},
 rdl: {a:[[65,21],[65,37],[65,76],[62,59],[62,79],[65,103],[65,132]],b:[[25,45],[41,54],[87,76],[45,77],[54,103],[76,103],[80,132]],view:'side',weights:true},
 shoulder: {a:{head:[70,21],shoulder:[70,38],hip:[70,76],elbow:[41,56],hand:[41,30]},b:{head:[70,21],shoulder:[70,38],hip:[70,76],elbow:[47,22],hand:[43,8]},view:'front',weights:true},
 curl: {a:{head:[70,21],shoulder:[70,38],hip:[70,76],elbow:[45,62],hand:[42,83]},b:{head:[70,21],shoulder:[70,38],hip:[70,76],elbow:[45,62],hand:[43,37]},view:'front',weights:true},
 lateral: {a:{head:[70,21],shoulder:[70,38],hip:[70,76],elbow:[45,61],hand:[38,82]},b:{head:[70,21],shoulder:[70,38],hip:[70,76],elbow:[34,42],hand:[15,45]},view:'front',weights:true},
};
const point = p=>p.join(',');
function Dumbbell({at}) {return <g transform={`translate(${at[0]},${at[1]})`} stroke="#0876b9" strokeWidth="3" strokeLinecap="round"><path d="M-9 0H9"/><path d="M-7 -5V5M7 -5V5" strokeWidth="5"/></g>}
function Limb({points,color='#427c94',width=9}){return <polyline points={points.map(point).join(' ')} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>}
function Pose({data,config,second}) {
 if(config.view==='front'){
  const {head,shoulder,hip,elbow,hand}=data, mirror=p=>[140-p[0],p[1]];
  return <g>
   <Limb points={[[60,74],[58,102],[53,132]]} width={12}/><Limb points={[[80,74],[82,102],[87,132]]} width={12}/>
   <Limb points={[[53,132],[45,132]]} width={8}/><Limb points={[[87,132],[95,132]]} width={8}/>
   <Limb points={[[56,39],elbow,hand]} color="#6096aa"/><Limb points={[[84,39],mirror(elbow),mirror(hand)]} color="#6096aa"/>
   <path d={`M53 39 Q70 31 87 39 L82 73 Q70 80 58 73Z`} fill="#0c8eaa"/>
   <circle cx={head[0]} cy={head[1]} r="10" fill="#8eb4c4"/><path d={`M70 30V35`} stroke="#8eb4c4" strokeWidth="8" strokeLinecap="round"/>
   {config.weights&&<><Dumbbell at={hand}/><Dumbbell at={mirror(hand)}/></>}
  </g>
 }
 const [head,shoulder,hip,elbow,hand,knee,foot]=data;
 const far=second?config.farB:config.farA;
 const shoe=config.tiptoe&&second?[foot[0]+7,132]:[foot[0]+9,foot[1]];
 return <g>
   {far&&<><Limb points={far} color="#a1bbc5" width={10}/><Limb points={[far[2],[far[2][0]+8,far[2][1]]]} color="#a1bbc5" width={7}/></>}
   <Limb points={[hip,knee,foot]} width={12}/><Limb points={[foot,shoe]} width={8}/>
   <Limb points={[shoulder,hip]} color="#0c8eaa" width={21}/>
   <Limb points={[shoulder,elbow,hand]} color="#6096aa" width={9}/>
   <Limb points={[head,shoulder]} color="#8eb4c4" width={7}/><circle cx={head[0]} cy={head[1]} r="10" fill="#8eb4c4"/>
   {config.weights&&<Dumbbell at={hand}/>}
 </g>
}
export default function WorkoutIllustration({exercise,compact=false}) {
 const config=poses[exercise.art];
 if(!config)return null;
 return <figure className={`tw-art ${compact?'tw-art-compact':''}`}>
   <svg viewBox="0 0 320 154" role="img" aria-label={`رسم توضيحي مبسط لتمرين ${exercise.name}: وضعية البداية والنهاية`}>
     <rect x="166" y="1" width="153" height="152" rx="15" fill="#eaf6f7"/><rect x="1" y="1" width="153" height="152" rx="15" fill="#eff7fb"/>
     <g transform="translate(174,5)"><path d="M5 137H136" stroke="#bad7df" strokeWidth="2" strokeLinecap="round"/><Pose data={config.a} config={config}/></g>
     <g transform="translate(9,5)"><path d="M5 137H136" stroke="#bad7df" strokeWidth="2" strokeLinecap="round"/><Pose data={config.b} config={config} second/></g>
   </svg>
   {!compact&&<figcaption><span>١ · {exercise.art==='plank'?'اتخذ وضعية الثبات':'وضعية البداية'}</span><span>٢ · {exercise.art==='plank'?'حافظ على الوضعية':'وضعية النهاية'}</span></figcaption>}
 </figure>
}
