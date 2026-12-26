/* Plant du minuteur : des images de repos et, entre elles, de courtes poussées préparées à l'avance.
   Entre deux poussées rien ne tourne. Pas d'animation si la personne en a demandé moins. */
(function(){
const SEUILS=[.12,.25,.38,.52,.66,.79,.92],REPOS=e=>"plante/"+e+".webp",FILM=n=>"plante/"+n+".avif",DUREE=n=>n[0]==="p"?2850:n[0]==="t"?2400:1750;
const calme=matchMedia("(prefers-reduced-motion:reduce)"),FI=new Map(),RE=new Map();
let boite=null,A,F,vu=null,cible=null,joue=false,tour=0,apres=null,repit=0;
/* étape voulue : e0 graine, e1 à e8 pendant la session (les tomates mûrissent avant la fin), f1 à f8 fanée, b0 bourgeon de la récompense */
function film(n){if(!FI.has(n))FI.set(n,fetch(FILM(n)).then(r=>{if(!r.ok)throw 0;return r.arrayBuffer();}).then(b=>new Blob([b],{type:"image/avif"})).catch(()=>{setTimeout(()=>FI.delete(n),5000);return null;}));return FI.get(n);}
/* images de repos gardées en mémoire : le plant continue de pousser sans réseau */
function repos(e){if(!RE.has(e))RE.set(e,fetch(REPOS(e)).then(r=>{if(!r.ok)throw 0;return r.blob();}).then(b=>URL.createObjectURL(b)).catch(()=>{RE.delete(e);return null;}));return RE.get(e);}
let pret=false;async function provision(){if(pret)return;pret=true;for(const e of ["b0","e1","e2","e3","e4","e5","e6","e7","e8","e0","h0"])if(!await repos(e)){setTimeout(()=>{pret=false;},5000);return;}}
const charge=(im,u)=>new Promise(ok=>{im.onload=()=>ok(true);im.onerror=()=>ok(false);im.src=u;});
const attend=ms=>new Promise(r=>setTimeout(r,ms));
/* image introuvable (pas de réseau) : on garde celle qui est à l'écran et on réessaie, au plus tard 5 s après */
async function pose(e){const moi=tour,u=await repos(e);if(moi!==tour)return false;
  if(!u||!await charge(A,u)){repit=Date.now()+5000;setTimeout(avance,5100);return false;}
  if(A.decode)await A.decode().catch(()=>{});A.style.visibility="";F.style.visibility="hidden";vu=e;return true;}
async function avance(){
  if(joue||cible===null||cible===vu||document.hidden||Date.now()<repit)return;joue=true;const moi=tour;
  try{while(cible!==vu&&!document.hidden&&moi===tour){
    const c=cible,n=+c[1],a=vu?+vu[1]:-1;
    /* première image, retour à zéro ou moins d'animations : on pose directement */
    if(vu===null||c==="e0"||vu[0]==="f"||vu==="b0"||calme.matches||(c[0]==="e"&&n<a)){if(!await pose(c))return;continue;}
    let nom;
    if(c==="b0"){if(vu!=="e8"&&!await pose("e8"))return;nom="t0";}else
    if(c[0]==="f"){if(a!==n&&!await pose("e"+n))return;nom=c;}
    else{if(a<n-1&&!await pose("e"+(n-1)))return;nom="p"+(n-1);}
    const b=await Promise.race([film(nom),attend(5000)]);if(moi!==tour)return;
    if(!b){if(!await pose(c))return;continue;}
    repos(c);
    const u=URL.createObjectURL(b);if(await charge(F,u)){F.style.visibility="";A.style.visibility="hidden";await attend(DUREE(nom));}
    const va=moi===tour&&await pose(c);URL.revokeObjectURL(u);if(!va)return;
  }}finally{if(moi===tour)joue=false;}
  if(cible!==vu)avance();
}
document.addEventListener("visibilitychange",avance);
addEventListener("online",()=>{repit=0;avance();});
const stade=(ph,p)=>ph==="focus"?"e"+(1+SEUILS.filter(t=>p>=t).length):p>=1?"e8":"e0";
window.Plant={stade,image:repos,montre(b,ph,p,mort){
  if(b!==boite){boite=b;tour++;joue=false;vu=null;cible=null;b.replaceChildren();[A,F]=[0,1].map(()=>{const i=new Image();i.alt="";i.draggable=false;i.style.visibility="hidden";b.append(i);return i;});F.style.visibility="hidden";}
  const av=cible;
  if(mort)cible="f"+(av&&av[0]==="f"?av[1]:av?Math.max(1,Math.min(8,+av[1])):4);
  else if(ph==="focus")cible="e"+(1+SEUILS.filter(t=>p>=t).length);
  else cible=p>=1?(apres||"e8"):"e0";
  if(p<1||mort)apres=null;
  if(ph==="focus"){provision();repos("f"+cible[1]);}
  /* le film suivant est chargé d'avance, un seul à la fois */
  if(!calme.matches){if(ph==="focus"){film(cible==="e8"?"t0":"p"+cible[1]);}else if(cible==="e0")film("p0");}
  avance();},
  /* fin de session : le plant devient le bourgeon de la récompense. Répond true si le bourgeon est à l'écran. */
  async bourgeon(){
    const voit=()=>!!(boite&&boite.isConnected&&boite.offsetParent);if(calme.matches||!voit())return false;
    apres=cible="b0";avance();
    for(let ms=0;ms<11000&&vu!=="b0"&&apres==="b0"&&voit()&&Date.now()>=repit;){await attend(60);if(!document.hidden)ms+=60;}
    return vu==="b0"&&voit();},
  /* place du socle à l'écran, pour que la carte reprenne le bourgeon là où il est */
  socle(){const r=boite.getBoundingClientRect(),w=Math.min(r.width,r.height*520/583),h=w*583/520;return{x:r.left+r.width/2,y:r.top+(r.height-h)/2+h*.697,l:w*.954};},
  replante(){if(apres){apres="e0";cible="e0";avance();}},
  etat:()=>({vu,cible,joue,films:[...FI.keys()]})};
})();
